import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { requireStaff } from "@/server/session";
import { navItemsFor, ROLE_LABELS } from "@/lib/nav";
import { logoutAction } from "@/app/login/actions";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  return (
    <div className="-m-6">
      <div className="flex flex-wrap items-center gap-4 border-b border-byfix-border bg-byfix-card px-6 py-3">
        <nav aria-label="Menu utama" className="flex flex-1 flex-wrap gap-2">
          {navItemsFor(staff.roles).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-lg px-4 py-2 text-byfix-muted hover:bg-byfix-raised hover:text-byfix-white"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <span className="font-medium">{staff.name}</span>
        {staff.roles.map((r) => (
          <Badge key={r}>{ROLE_LABELS[r]}</Badge>
        ))}
        <form action={logoutAction}>
          <Button type="submit" variant="secondary">Log keluar</Button>
        </form>
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}
