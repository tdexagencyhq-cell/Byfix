/**
 * Role-based permissions and the password-visibility rule.
 * A staff member may hold several roles; an action is allowed if any role grants it.
 */
import type { TicketStatus } from "@/domain/status";

export type Role = "OWNER" | "MANAGER" | "TECHNICIAN" | "COUNTER" | "SOCIAL_ADMIN";

export type Action =
  | "checkin.confirm"
  | "ticket.view"
  | "ticket.status"
  | "payment.record"
  | "ticket.quote"
  | "inbox.use"
  | "price.edit"
  | "staff.manage"
  | "customer.view"
  | "customer.tag"
  | "customer.export"
  | "customer.edit"
  | "guard.override"
  | "message.resend"
  | "pdpa.manage";

const MATRIX: Record<Action, readonly Role[]> = {
  "checkin.confirm": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
  "ticket.view": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
  "ticket.status": ["OWNER", "MANAGER", "TECHNICIAN"],
  // Recording the payment also closes the ticket (-> SELESAI), so COUNTER can finish a collection
  // without holding ticket.status.
  "payment.record": ["OWNER", "MANAGER", "COUNTER", "TECHNICIAN"],
  "ticket.quote": ["OWNER", "MANAGER", "TECHNICIAN"],
  "inbox.use": ["OWNER", "MANAGER", "SOCIAL_ADMIN"],
  "price.edit": ["OWNER"],
  "staff.manage": ["OWNER"],
  "customer.view": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER", "SOCIAL_ADMIN"],
  "customer.tag": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
  "customer.export": ["OWNER", "MANAGER"],
  // PDPA right of correction on /pelanggan/[id]. (Counter updates a returning customer only at check-in, audited.)
  "customer.edit": ["OWNER", "MANAGER"],
  "guard.override": ["OWNER", "MANAGER"],
  "message.resend": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
  "pdpa.manage": ["OWNER"],
};

/** True if any of the given roles grants the action. */
export function can(roles: Role[], action: Action): boolean {
  return roles.some((r) => MATRIX[action].includes(r));
}

const PASSWORD_VISIBLE_STATUSES: readonly TicketStatus[] = ["DIAGNOSIS", "SEDANG_BAIKI"];

/**
 * Device password is visible only to the assigned technician, and only while the
 * device is being diagnosed or repaired. Owner/manager/social admin never see it
 * unless they are also the assigned technician.
 */
export function canViewPassword(
  staff: { id: string; roles: Role[] },
  t: { assignedTechId: string | null; status: TicketStatus },
): boolean {
  return (
    staff.roles.includes("TECHNICIAN") &&
    staff.id === t.assignedTechId &&
    PASSWORD_VISIBLE_STATUSES.includes(t.status)
  );
}
