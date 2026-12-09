import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/session";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { markConversationRead, REPLY_WINDOW_MS } from "@/server/inbox";
import { activeTicketsForPhone } from "@/server/customers";
import { statusLink } from "@/server/notifications";
import { can } from "@/domain/permissions";
import { formatPhone } from "@/domain/phone";
import { STATUS_LABEL } from "@/domain/status";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { AutoRefresh } from "../AutoRefresh";
import { ConversationList, parseFilter } from "../ConversationList";
import { ReplyForm } from "./ReplyForm";

const timeFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ params, searchParams }: { params: Promise<{ conversationId: string }>; searchParams: Promise<{ f?: string }> }) {
  const staff = await requireStaff("inbox.use");
  const { conversationId } = await params;
  const filter = parseFilter((await searchParams).f);
  const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conv) notFound();
  // Opening a conversation clears its unread count (shared across staff).
  await markConversationRead(conv.id);

  const [messages, customer, tickets, assignee] = await Promise.all([
    prisma.inboxMessage.findMany({ where: { conversationId: conv.id }, orderBy: { at: "asc" }, take: 500 }),
    prisma.customer.findFirst({ where: conv.customerId ? { id: conv.customerId } : { phone: conv.phone } }),
    activeTicketsForPhone(conv.phone),
    conv.assignedStaffId ? prisma.staff.findUnique({ where: { id: conv.assignedStaffId }, select: { name: true } }) : null,
  ]);
  if (customer) await audit(staff.id, "customer.view", customer.id);
  const windowOpen = !!conv.lastInboundAt && Date.now() - conv.lastInboundAt.getTime() <= REPLY_WINDOW_MS;

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr_16rem]">
      <AutoRefresh />
      <aside aria-label="Senarai perbualan" className="hidden lg:block"><ConversationList staffId={staff.id} filter={filter} activeId={conv.id} /></aside>

      <section aria-label="Perbualan" className="flex min-h-[32rem] flex-col rounded-xl border border-byfix-border bg-byfix-card">
        <header className="flex items-center justify-between gap-2 border-b border-byfix-border p-4">
          <div>
            <Link href={`/inbox?f=${filter}`} className="text-sm text-byfix-muted underline lg:hidden">Kembali</Link>
            <h1 className="text-lg font-semibold">{customer?.name ?? formatPhone(conv.phone)}</h1>
            {customer && <p className="text-sm text-byfix-muted">{formatPhone(conv.phone)}</p>}
          </div>
          <Badge tone={assignee ? "neutral" : "warning"}>{assignee ? assignee.name : "Belum diambil"}</Badge>
        </header>
        <ol className="flex-1 space-y-2 overflow-y-auto p-4">
          {messages.length === 0 && <li className="text-byfix-muted">Belum ada mesej.</li>}
          {messages.map((m) => (
            <li key={m.id} className={cn("max-w-[80%] whitespace-pre-wrap break-words rounded-xl px-4 py-2", m.direction === "IN" ? "bg-byfix-raised" : "ml-auto bg-byfix-red/30")}>
              <p>{m.body}</p>
              <p className="mt-1 text-xs text-byfix-muted">{timeFmt.format(m.at)}</p>
            </li>
          ))}
        </ol>
        <footer className="border-t border-byfix-border p-4">
          <ReplyForm
            id={conv.id}
            mine={conv.assignedStaffId === staff.id}
            assigneeName={assignee?.name ?? null}
            canForce={can(staff.roles, "guard.override")}
            windowOpen={windowOpen}
            templates={tickets.map((t) => ({ ticketId: t.id, label: `Hantar status ${t.number}` }))}
          />
        </footer>
      </section>

      <aside aria-label="Profil pelanggan" className="space-y-3 rounded-xl border border-byfix-border bg-byfix-card p-4">
        <h2 className="font-semibold">Pelanggan</h2>
        {customer ? (
          <div className="text-sm">
            <p>{customer.name}</p>
            <p className="text-byfix-muted">{formatPhone(customer.phone)}</p>
            {customer.tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{customer.tags.map((t) => <Badge key={t}>{t}</Badge>)}</p>}
          </div>
        ) : (
          <p className="text-sm text-byfix-muted">Bukan pelanggan berdaftar.</p>
        )}
        <h2 className="pt-2 font-semibold">Tiket aktif</h2>
        {tickets.length === 0 && <p className="text-sm text-byfix-muted">Tiada tiket aktif.</p>}
        <ul className="space-y-2">
          {tickets.map((t) => (
            <li key={t.id} className="rounded-lg border border-byfix-border p-3 text-sm">
              <p className="font-medium">{t.number}</p>
              <p className="text-byfix-muted">{STATUS_LABEL[t.status]}</p>
              <a href={statusLink(t.statusToken)} target="_blank" rel="noreferrer" className="break-all underline">Pautan status</a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
