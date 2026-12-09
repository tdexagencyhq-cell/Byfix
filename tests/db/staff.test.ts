import { test, expect, beforeEach, afterAll } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/server/db";
import { changeOwnPassword, resetStaffPassword, setStaffActive } from "@/server/staff";
import { resetDb } from "./helpers";

let ownerId: string;
let staffId: string;
beforeEach(async () => {
  await resetDb();
  ownerId = (await prisma.staff.create({ data: { name: "o", username: "owner", passwordHash: await bcrypt.hash("owner-pass-123", 4), roles: ["OWNER"] } })).id;
  staffId = (await prisma.staff.create({ data: { name: "s", username: "siti", passwordHash: await bcrypt.hash("siti-pass-123", 4), roles: ["COUNTER"] } })).id;
});
afterAll(() => prisma.$disconnect());

test("change own password: needs the current one, min 10 chars, bcrypt 12, bumps sessionVersion, audited", async () => {
  await expect(changeOwnPassword(staffId, "salah-pass", "baharu-pass-123")).rejects.toThrow("Kata laluan semasa salah");
  await expect(changeOwnPassword(staffId, "siti-pass-123", "pendek123")).rejects.toThrow("sekurang-kurangnya 10 aksara");
  await expect(changeOwnPassword(staffId, "siti-pass-123", "siti-pass-123")).rejects.toThrow("mesti berbeza");
  const sv = await changeOwnPassword(staffId, "siti-pass-123", "baharu-pass-123");
  const s = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
  expect(sv).toBe(1);
  expect(s.sessionVersion).toBe(1);
  expect(bcrypt.getRounds(s.passwordHash)).toBe(12);
  expect(await bcrypt.compare("baharu-pass-123", s.passwordHash)).toBe(true);
  expect(await prisma.auditLog.count({ where: { action: "staff.password.change", targetId: staffId } })).toBe(1);
});

test("owner reset: temporary password once, must change at next login, old sessions end, audited", async () => {
  await expect(resetStaffPassword(staffId, ownerId)).rejects.toThrow("Tiada akses");
  await expect(resetStaffPassword(ownerId, ownerId)).rejects.toThrow();
  const temp = await resetStaffPassword(ownerId, staffId);
  expect(temp.length).toBeGreaterThanOrEqual(16);
  const s = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
  expect([s.mustChangePassword, s.sessionVersion]).toEqual([true, 1]);
  expect(await bcrypt.compare(temp, s.passwordHash)).toBe(true);
  expect(await prisma.auditLog.count({ where: { action: "staff.password.reset", staffId: ownerId, targetId: staffId } })).toBe(1);
  // The staff member then sets their own password, which clears the flag.
  await changeOwnPassword(staffId, temp, "pilihan-sendiri-1");
  expect((await prisma.staff.findUniqueOrThrow({ where: { id: staffId } })).mustChangePassword).toBe(false);
});

test("owner deactivates and reactivates staff; both audited; non-owner refused", async () => {
  await expect(setStaffActive(staffId, ownerId, false)).rejects.toThrow("Tiada akses");
  await setStaffActive(ownerId, staffId, false);
  let s = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
  expect([s.active, s.sessionVersion]).toEqual([false, 1]);
  await setStaffActive(ownerId, staffId, true);
  s = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
  expect(s.active).toBe(true);
  const actions = (await prisma.auditLog.findMany({ where: { targetId: staffId }, orderBy: { at: "asc" } })).map((a) => a.action);
  expect(actions).toEqual(["staff.deactivate", "staff.reactivate"]);
  await expect(setStaffActive(ownerId, staffId, true)).rejects.toThrow("Staf tidak dijumpai");
});
