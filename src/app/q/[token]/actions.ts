"use server";
import { normalizePhone } from "@/domain/phone";
import { allowGlobal, BUSY_MESSAGE } from "@/server/public-limiter";
import { decideQuote, GENERIC_ERROR, QuoteError, verifyQuotePhone } from "@/server/quotes";

const TEN_MIN = 10 * 60_000;
type Decision = "SETUJU" | "TOLAK" | "NAK_BERCAKAP";

/**
 * Public action: only QuoteError messages reach the customer.
 * The phone comes from the signed link param when valid; a typed number is only a fallback.
 */
export async function decideQuoteAction(
  token: string,
  decision: Decision,
  input: { signedN: string | null; typedPhone: string; optionId: string | null },
): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
  // Malformed tokens are rejected before any limiter bucket or DB access.
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, error: "Pautan tidak sah" };
  if (!allowGlobal(`quote:${token}`, 10, TEN_MIN) || !allowGlobal("quote", 600, TEN_MIN)) return { ok: false, error: BUSY_MESSAGE };
  try {
    if (!["SETUJU", "TOLAK", "NAK_BERCAKAP"].includes(decision)) throw new QuoteError("Pilihan tidak sah");
    const t = String(token);
    const signed = verifyQuotePhone(t, input.signedN);
    const phone = signed ?? normalizePhone(String(input.typedPhone ?? ""));
    if (!phone && decision !== "NAK_BERCAKAP") throw new QuoteError("Sila masukkan nombor telefon anda yang sah");
    // Typed numbers are checked against the ticket; guessing is limited per quote link.
    if (!signed && decision !== "NAK_BERCAKAP" && !allowGlobal(`quote-typed:${t}`, 5, TEN_MIN)) return { ok: false, error: BUSY_MESSAGE };
    const r = await decideQuote(t, decision, phone ?? "", input.optionId ? String(input.optionId) : null, new Date(), { typed: !signed });
    return { ok: true, changed: r.changed };
  } catch (e) {
    if (e instanceof QuoteError) return { ok: false, error: e.message };
    console.error("decideQuoteAction failed", e);
    return { ok: false, error: GENERIC_ERROR };
  }
}
