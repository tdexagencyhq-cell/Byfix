import Link from "next/link";
import { prisma } from "@/server/db";
import { UNCLAIMED_WHERE } from "@/server/inbox";
import { Badge } from "@/components/ui/Badge";
import { formatPhone } from "@/domain/phone";
import { cn } from "@/lib/cn";

export type InboxFilter = "belum" | "saya" | "semua";
const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: "belum", label: "Belum diambil" },
  { key: "saya", label: "Saya" },
  { key: "semua", label: "Semua" },
];

export function parseFilter(v: string | undefined): InboxFilter {
  return v === "belum" || v === "saya" ? v : "semua";
}

const timeFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

export async function ConversationList({ staffId, filter, activeId }: { staffId: string; filter: InboxFilter; activeId?: string }) {
  const where = filter === "belum" ? UNCLAIMED_WHERE : filter === "saya" ? { assignedStaffId: staffId } : {};
  const convs = await prisma.conversation.findMany({
    where,
    orderBy: [{ lastMessageAt: "desc" }],
    take: 200,
    include: { messages: { orderBy: { at: "desc" }, take: 1, select: { body: true, direction: true } } },
  });
  convs.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0));
  const staff = await prisma.staff.findMany({ where: { id: { in: convs.map((c) => c.assignedStaffId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const names = new Map(staff.map((s) => [s.id, s.name]));
  const customers = await prisma.customer.findMany({ where: { id: { in: convs.map((c) => c.customerId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const cname = new Map(customers.map((c) => [c.id, c.name]));

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label="Tapis perbualan" className="flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/inbox?f=${f.key}`}
            role="tab"
            aria-selected={filter === f.key}
            className={cn("min-h-11 rounded-lg px-3 py-2 text-sm", filter === f.key ? "bg-byfix-red text-byfix-white" : "border border-byfix-border text-byfix-muted hover:bg-byfix-raised")}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {convs.length === 0 && <p className="text-byfix-muted">Tiada perbualan.</p>}
      <ul className="divide-y divide-byfix-border rounded-xl border border-byfix-border bg-byfix-card">
        {convs.map((c) => {
          const last = c.messages[0];
          return (
            <li key={c.id}>
              <Link href={`/inbox/${c.id}?f=${filter}`} aria-current={c.id === activeId ? "page" : undefined} className={cn("block px-4 py-3 hover:bg-byfix-raised", c.id === activeId && "bg-byfix-raised")}>
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("truncate", c.unread > 0 && "font-semibold")}>{cname.get(c.customerId ?? "") ?? formatPhone(c.phone)}</span>
                  {c.unread > 0 && <Badge tone="red">{c.unread}</Badge>}
                </div>
                <p className="mt-1 truncate text-sm text-byfix-muted">{last ? `${last.direction === "OUT" ? "Anda: " : ""}${last.body}` : "Belum ada mesej"}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-byfix-muted">
                  <span>{timeFmt.format(c.lastMessageAt)}</span>
                  <Badge tone={c.assignedStaffId ? "neutral" : "warning"} className="text-xs">{c.assignedStaffId ? (names.get(c.assignedStaffId) ?? "Staf") : "Belum diambil"}</Badge>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
