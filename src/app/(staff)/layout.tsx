import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { requireStaff } from "@/server/session";
import { can } from "@/domain/permissions";
import { totalUnread } from "@/server/inbox";
import { NavBadge } from "./inbox/NavBadge";
import { navItemsFor, ROLE_LABELS } from "@/lib/nav";
import { BrandHeader } from "@/components/BrandShell";
import { GlobalSearch } from "@/components/GlobalSearch";
import { logoutAction } from "@/app/login/actions";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const unread = can(staff.roles, "inbox.use") ? await totalUnread() : 0;
  return (
    <div>
      <BrandHeader />
      <div className="flex flex-wrap items-center gap-4 border-b border-byfix-border bg-byfix-card px-6 py-3">
        <nav aria-label="Menu utama" className="flex flex-1 flex-wrap gap-2">
          {navItemsFor(staff.roles).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-lg px-4 py-2 text-byfix-muted hover:bg-byfix-raised hover:text-byfix-white"
            >
              {n.label}
              {n.href === "/inbox" && <NavBadge initial={unread} />}
            </Link>
          ))}
        </nav>
        {can(staff.roles, "customer.view") && <GlobalSearch />}
        <span className="font-medium">{staff.name}</span>
        {staff.roles.map((r) => (
          <Badge key={r}>{ROLE_LABELS[r]}</Badge>
        ))}
        <Link href="/kata-laluan" className="text-byfix-muted underline">Tukar kata laluan</Link>
        <form action={logoutAction}>
          <Button type="submit" variant="secondary">Log keluar</Button>
        </form>
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}
