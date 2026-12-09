import { can, type Action, type Role } from "@/domain/permissions";

export type NavItem = { label: string; href: string; action: Action };

export const NAV_ITEMS: readonly NavItem[] = [
  { label: "Hari ini", href: "/", action: "customer.view" },
  { label: "Papan Tiket", href: "/papan", action: "ticket.view" },
  { label: "Kaunter", href: "/kaunter", action: "checkin.confirm" },
  { label: "Pelanggan", href: "/pelanggan", action: "customer.view" },
  { label: "Inbox", href: "/inbox", action: "inbox.use" },
  { label: "Harga", href: "/harga", action: "price.edit" },
  { label: "Staf", href: "/staf", action: "staff.manage" },
  { label: "PDPA", href: "/pdpa", action: "pdpa.manage" },
];

export function navItemsFor(roles: Role[]): NavItem[] {
  return NAV_ITEMS.filter((n) => can(roles, n.action));
}

export function firstNavHref(roles: Role[]): string {
  // Counter staff land on check-in even though they may also view the board.
  if (!can(roles, "ticket.status") && can(roles, "checkin.confirm")) return "/kaunter";
  return navItemsFor(roles).find((n) => n.href !== "/")?.href ?? "/login";
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Pemilik",
  MANAGER: "Pengurus",
  TECHNICIAN: "Juruteknik",
  COUNTER: "Kaunter",
  SOCIAL_ADMIN: "Pentadbir Sosial",
};
