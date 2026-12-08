import { test, expect, vi, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { FakeStorage } from "@/server/storage";
import { submitDraft, confirmCheckin } from "@/server/checkin";
import { resetDb, makeStaff } from "./helpers";

vi.mock("@/server/consent", () => ({
  recordConsent: vi.fn(async () => {
    throw new Error("consent db down");
  }),
}));

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const form = {
  phone: "012-345 6789", name: "Ali", source: "TT", brand: "Apple", model: "iPhone 13",
  problems: ["Skrin pecah"], wasWet: "TIDAK", passwordMode: "TIDAK_BERI",
  consentService: true, consentMarketing: false, termsAccepted: true,
};
const checklist = Object.fromEntries(["Skrin", "Butang", "Kamera depan", "Kamera belakang", "Face ID/Cap jari", "Speaker", "Mic", "Port cas", "Badan/rangka"].map((k) => [k, "OK"]));

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("a failing consent write never releases the draft or duplicates the ticket", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const staff = await makeStaff();
  const { draftId } = await submitDraft({ form, signaturePng: PNG, secret: null }, { storage: new FakeStorage() });
  const input = { warrantyMonths: 3, etaDone: new Date("2026-12-12T10:00:00Z"), depositSen: 0, checklist, beforePhotoKeys: ["before/a.jpg", "before/b.jpg", "before/c.jpg"] };
  const r = await confirmCheckin(draftId, input, staff.id);
  expect(r.number).toMatch(/^R-/);
  await expect(confirmCheckin(draftId, input, staff.id)).rejects.toThrow();
  expect(await prisma.ticket.count()).toBe(1);
  expect((await prisma.checkinDraft.findUniqueOrThrow({ where: { id: draftId } })).consumedAt).not.toBeNull();
});
