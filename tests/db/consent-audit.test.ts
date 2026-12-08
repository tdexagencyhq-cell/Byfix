import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { recordConsent } from "@/server/consent";
import { audit } from "@/server/audit";
import { NOTICE_VERSION } from "@/content/notis-privasi";
import { findOrCreateCustomer } from "@/server/customers";
import { resetDb, makeStaff } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("recordConsent stores kind, choice, notice version and source", async () => {
  const { customer } = await findOrCreateCustomer({ phone: "0123456789", name: "Ali", source: "FB" });
  await recordConsent(customer.id, "MARKETING", false, "CHECKIN");
  await recordConsent(customer.id, "MARKETING", true, "STAFF");
  const rows = await prisma.consent.findMany({ orderBy: { at: "asc" } });
  expect(rows.map((r) => [r.kind, r.granted, r.source])).toEqual([
    ["MARKETING", false, "CHECKIN"],
    ["MARKETING", true, "STAFF"],
  ]);
  expect(rows[0].noticeVersion).toBe(NOTICE_VERSION);
});

test("audit writes a row", async () => {
  const s = await makeStaff();
  await audit(s.id, "LINK_CUSTOMER_IN_PERSON", "draft1");
  const r = await prisma.auditLog.findFirstOrThrow();
  expect([r.staffId, r.action, r.targetId]).toEqual([s.id, "LINK_CUSTOMER_IN_PERSON", "draft1"]);
});
