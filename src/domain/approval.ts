export type QuoteDecision = "SETUJU" | "TOLAK" | "NAK_BERCAKAP";

export interface QuoteState {
  decision: QuoteDecision | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  /** Customer asked to be called before deciding. Does not lock the quote. */
  wantsCall?: boolean;
}

/**
 * True when the extra cost needs the customer's decision (no limit = always ask).
 * The limit is cumulative: extras already approved on the ticket (auto or by the customer) count toward it.
 */
export function quoteNeedsCustomer(extraSen: number, autoApproveLimitSen: number | null, alreadyApprovedSen = 0): boolean {
  if (autoApproveLimitSen === null) return true;
  return alreadyApprovedSen + extraSen > autoApproveLimitSen;
}

export interface DecisionInput {
  decision: QuoteDecision;
  byPhone: string;
  at: Date;
}

/**
 * Applies a customer decision to a quote.
 * SETUJU / TOLAK lock the quote; the first lock wins.
 * NAK_BERCAKAP only flags that the customer wants a call and leaves the quote open.
 */
export function applyDecision(
  q: QuoteState,
  input: DecisionInput,
): { changed: boolean; quote: QuoteState } {
  if (q.decision !== null) return { changed: false, quote: q };

  if (input.decision === "NAK_BERCAKAP") {
    // Only the false -> true flip counts as a change, so a repeat never re-alerts staff.
    if (q.wantsCall) return { changed: false, quote: q };
    return { changed: true, quote: { ...q, wantsCall: true } };
  }

  return {
    changed: true,
    quote: {
      ...q,
      decision: input.decision,
      decidedBy: input.byPhone,
      decidedAt: input.at,
    },
  };
}
