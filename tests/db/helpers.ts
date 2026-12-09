import { prisma } from "@/server/db";
import type { CreateTicketInput } from "@/server/tickets";

export async function resetDb() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = rows.map((r) => `"${r.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function makeStaff(username = "counter1") {
  return prisma.staff.create({
    data: { name: username, username, passwordHash: "x", roles: ["COUNTER"] },
  });
}

export const validInput: CreateTicketInput = {
  phone: "012-345 6789",
  name: "Ali",
  source: "TT",
  brand: "Apple",
  model: "iPhone 12",
  imei: "356938035643809",
  problems: ["Skrin pecah"],
  secret: { kind: "PIN", value: "1234" },
  warrantyMonths: 3,
  etaDone: new Date("2026-12-10T10:00:00Z"),
  checklist: { skrin: true },
  termsAcceptedAt: new Date("2026-12-07T10:00:00Z"),
  signatureKey: "sig/1.png",
  beforePhotoKeys: ["a", "b", "c"],
};

export async function addPhotos(ticketId: string, phase: "BEFORE" | "AFTER", n = 3) {
  await prisma.ticketPhoto.createMany({
    data: Array.from({ length: n }, (_, i) => ({ ticketId, phase, storageKey: `${phase}-${i}` })),
  });
}

/** Marks the post-repair test checklist complete (needed for QC -> SIAP_DIAMBIL). */
export async function addQcChecklist(ticketId: string) {
  const { QC_CHECKLIST_ITEMS } = await import("@/domain/qc");
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { qcChecklist: { items: Object.fromEntries(QC_CHECKLIST_ITEMS.map((k) => [k, "OK"])), staffId: "test", at: new Date().toISOString() } },
  });
}
