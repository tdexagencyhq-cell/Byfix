import { describe, test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { findOrCreateCustomer, isReturningCustomer, activeTicketsForPhone, updateCustomerProfile } from "@/server/customers";
import { createTicket } from "@/server/tickets";
import { resetDb, makeStaff, validInput } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("same customer for different phone formats", async () => {
  const a = await findOrCreateCustomer({ phone: "012-345 6789", name: "Ali", source: "TT" });
  const b = await findOrCreateCustomer({ phone: "+60123456789", name: "Ali" });
  expect(b.customer.id).toBe(a.customer.id);
  expect(a.isNew).toBe(true);
  expect(b.isNew).toBe(false);
  expect(a.customer.phone).toBe("60123456789");
});

test("new customer needs source", async () => {
  await expect(findOrCreateCustomer({ phone: "0191112222", name: "X" })).rejects.toThrow(
    "Sumber pelanggan wajib diisi",
  );
});

test("invalid phone rejected", async () => {
  await expect(findOrCreateCustomer({ phone: "123", name: "X", source: "FB" })).rejects.toThrow();
});

test("returning customer and active tickets", async () => {
  const s = await makeStaff();
  const t = await createTicket(validInput, s.id);
  expect(await isReturningCustomer(t.customerId)).toBe(true);
  expect(await isReturningCustomer("nope")).toBe(false);
  expect((await activeTicketsForPhone("012-3456789")).map((x) => x.id)).toEqual([t.id]);
  await prisma.ticket.update({ where: { id: t.id }, data: { status: "SELESAI" } });
  expect(await activeTicketsForPhone("0123456789")).toEqual([]);
});

describe("profile correction (PDPA)", () => {
  test("OWNER/MANAGER only, validated with check-in caps, audited", async () => {
    const { customer } = await findOrCreateCustomer({ phone: "0123456789", name: "Ali", source: "TT" });
    const owner = await prisma.staff.create({ data: { name: "o", username: "o1", passwordHash: "x", roles: ["OWNER"] } });
    const counter = await prisma.staff.create({ data: { name: "c", username: "c1", passwordHash: "x", roles: ["COUNTER"] } });
    await expect(updateCustomerProfile(customer.id, counter.id, { name: "X" })).rejects.toThrow("Tiada akses");
    await expect(updateCustomerProfile(customer.id, owner.id, { name: "  " })).rejects.toThrow("Sila isi nama");
    await expect(updateCustomerProfile(customer.id, owner.id, { name: "a".repeat(101) })).rejects.toThrow("Nama terlalu panjang");
    await expect(updateCustomerProfile(customer.id, owner.id, { address: "a".repeat(301) })).rejects.toThrow("Alamat terlalu panjang");
    await expect(updateCustomerProfile(customer.id, owner.id, { email: "bukan-emel" })).rejects.toThrow("Emel tidak sah");
    const c = await updateCustomerProfile(customer.id, owner.id, { name: " Ali Bin Abu ", email: "ali@example.com", address: "Jalan 2" });
    expect([c.name, c.email, c.address, c.phone]).toEqual(["Ali Bin Abu", "ali@example.com", "Jalan 2", "60123456789"]);
    const cleared = await updateCustomerProfile(customer.id, owner.id, { email: "" });
    expect(cleared.email).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "customer.edit", staffId: owner.id, targetId: customer.id } })).toBe(2);
  });
});
