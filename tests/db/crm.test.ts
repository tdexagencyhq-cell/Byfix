import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { createTicket } from "@/server/tickets";
import { addCustomerTag, globalSearch, listCustomers, removeCustomerTag, viewCustomerProfile } from "@/server/crm";
import { resetDb, makeStaff, validInput } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("search, profile totals, audit, tags", async () => {
  const staff = await makeStaff();
  const t1 = await createTicket(validInput, staff.id);
  const t2 = await createTicket({ ...validInput, imei: undefined, model: "iPhone 13" }, staff.id);
  await prisma.ticket.update({ where: { id: t1.id }, data: { status: "SELESAI", paymentSen: 25000 } });
  await prisma.ticket.update({ where: { id: t2.id }, data: { paymentSen: 9900 } });
  const cust = await prisma.customer.findFirstOrThrow();

  const bySearch = await globalSearch("012-345 6789", { includeTickets: true });
  expect(bySearch.customers.map((c) => c.id)).toEqual([cust.id]);
  expect(bySearch.customers[0].ticketCount).toBe(2);
  expect((await globalSearch(t2.number, { includeTickets: true })).directTicketId).toBe(t2.id);
  expect((await globalSearch("356938035643809", { includeTickets: true })).tickets.map((t) => t.id)).toEqual([t1.id]);
  expect((await globalSearch("ali", { includeTickets: false })).customers).toHaveLength(1);
  expect((await globalSearch("zzz", { includeTickets: true })).customers).toHaveLength(0);

  // Without ticket.view (SOCIAL_ADMIN): no ticket data via ticket-number or IMEI search.
  const blind = await globalSearch(t2.number, { includeTickets: false });
  expect(blind).toEqual({ directTicketId: null, customers: [], tickets: [] });
  expect((await globalSearch("356938035643809", { includeTickets: false })).tickets).toEqual([]);
  expect((await globalSearch("012-345 6789", { includeTickets: false })).tickets).toEqual([]);

  const p = await viewCustomerProfile(cust.id, staff.id);
  expect(p?.totalSpentSen).toBe(25000);
  expect(p?.visitCount).toBe(2);
  expect(p?.devices).toHaveLength(2);
  expect(await prisma.auditLog.count({ where: { action: "customer.view", targetId: cust.id } })).toBe(1);

  await addCustomerTag(cust.id, "VIP");
  await expect(addCustomerTag(cust.id, "vip")).rejects.toThrow();
  expect((await listCustomers({ tag: "VIP" })).map((c) => c.id)).toEqual([cust.id]);
  expect(await removeCustomerTag(cust.id, "VIP")).toEqual([]);
});
