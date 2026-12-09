import { prisma } from "./db";

/**
 * Actions written by the app today. Stored as a plain string; this union only documents and autocompletes.
 * Actions are fixed codes and never carry free text (older `QUOTE_*: <note>` rows are scrubbed on anonymisation).
 * Mapping from the PDPA wording: VIEW_CUSTOMER = customer.view, EXPORT_CUSTOMER = customer.export,
 * REVEAL_PASSWORD = PASSWORD_REVEAL, EDIT_CUSTOMER = customer.edit.
 */
export type KnownAuditAction =
  | "customer.view"
  | "customer.export"
  | "customer.edit"
  | "customer.anonymise"
  | "PASSWORD_REVEAL"
  | "LINK_CUSTOMER_IN_PERSON"
  | "PAYMENT_RECORDED"
  | "QUOTE_STAFF_SETUJU"
  | "QUOTE_STAFF_TOLAK"
  | "QUOTE_WITHDRAWN"
  | "OVERRIDE_GUARD"
  | "photos.purge"
  | "pdpa.incident"
  | "pdpa.request"
  | "staff.password.change"
  | "staff.password.reset"
  | "staff.reactivate"
  | "staff.deactivate";

export type AuditAction = KnownAuditAction | (string & Record<never, never>);

/** Audit trail (PDPA): profile views, exports, password reveals, retention jobs. */
export async function audit(staffId: string, action: AuditAction, targetId: string): Promise<void> {
  await prisma.auditLog.create({ data: { staffId, action, targetId } });
}
