import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { findOrCreateCustomer, isReturningCustomer, activeTicketsForPhone } from "@/server/customers";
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
