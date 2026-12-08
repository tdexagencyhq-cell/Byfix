import { test, expect } from "vitest";
import { parseDraftForm } from "@/domain/checkin";

const base = {
  phone: "012-345 6789", name: "Ali Bin Abu", brand: "Apple", model: "iPhone 13",
  problems: ["Skrin pecah"], wasWet: "TIDAK", passwordMode: "TIDAK_BERI",
  consentService: true, consentMarketing: false, termsAccepted: true, hasSignature: true,
};

test("valid new customer needs source", () => {
  const r = parseDraftForm({ ...base }, { customerExists: false });
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toBe("Sila pilih bagaimana anda mengetahui kami");
  expect(parseDraftForm({ ...base, source: "TT" }, { customerExists: false }).ok).toBe(true);
  expect(parseDraftForm({ ...base }, { customerExists: true }).ok).toBe(true);
});

test("Lain-lain source needs text", () => {
  expect(parseDraftForm({ ...base, source: "LAIN_LAIN" }, { customerExists: false }).ok).toBe(false);
  expect(parseDraftForm({ ...base, source: "LAIN_LAIN", sourceOther: "Kawan" }, { customerExists: false }).ok).toBe(true);
});

test("service consent, terms, signature, problem, phone are required", () => {
  const ctx = { customerExists: true };
  expect(parseDraftForm({ ...base, consentService: false }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, termsAccepted: false }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, hasSignature: false }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, problems: [] }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, phone: "123" }, ctx).ok).toBe(false);
});

test("auto-approve limit parsed to sen; alt phone normalized", () => {
  const r = parseDraftForm({ ...base, source: "FB", autoApproveRm: "50", altPhone: "019-111 2222", altRelation: "Isteri" }, { customerExists: false });
  expect(r.ok && r.value.autoApproveLimitSen).toBe(5000);
  expect(r.ok && r.value.altPhone).toBe("60191112222");
  expect(parseDraftForm({ ...base, source: "FB", altPhone: "12" }, { customerExists: false }).ok).toBe(false);
});

test("problems are whitelisted and fields are length-capped", () => {
  const ctx = { customerExists: true };
  expect(parseDraftForm({ ...base, problems: ["<script>"] }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, problems: ["Lain-lain: skrin hijau"] }, ctx).ok).toBe(true);
  expect(parseDraftForm({ ...base, name: "a".repeat(101) }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, email: "a".repeat(255) }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, address: "a".repeat(301) }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, howDamaged: "a".repeat(501) }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, model: "a".repeat(81) }, ctx).ok).toBe(false);
  expect(parseDraftForm({ ...base, altRelation: "a".repeat(41) }, ctx).ok).toBe(false);
});
