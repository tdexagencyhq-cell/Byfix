import Link from "next/link";
import { requireStaff } from "@/server/session";
import { listCustomers } from "@/server/crm";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatPhone } from "@/domain/phone";
import { PRESET_TAGS } from "@/domain/search";
import { SOURCES } from "@/domain/checkin";

export const dynamic = "force-dynamic";

const field = "mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; source?: string }> }) {
  await requireStaff("customer.view");
  const sp = await searchParams;
  const source = SOURCES.find((s) => s.value === sp.source)?.value;
  const rows = await listCustomers({ q: sp.q, tag: sp.tag?.slice(0, 30) || undefined, source });
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-semibold">Pelanggan</h1>
      <form method="get" className="grid gap-3 md:grid-cols-4">
        <label className="text-sm text-byfix-muted md:col-span-2">Nama atau telefon
          <input name="q" defaultValue={sp.q ?? ""} className={field} />
        </label>
        <label className="text-sm text-byfix-muted">Tag
          <input name="tag" list="tag-list" defaultValue={sp.tag ?? ""} className={field} />
          <datalist id="tag-list">{PRESET_TAGS.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        <label className="text-sm text-byfix-muted">Sumber
          <select name="source" defaultValue={source ?? ""} className={field}>
            <option value="">Semua</option>
            {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <div><Button type="submit">Tapis</Button></div>
      </form>
      <Card>
        {rows.length === 0 ? <p className="text-byfix-muted">Tiada pelanggan dijumpai</p> : (
          <ul className="divide-y divide-byfix-border">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <Link href={`/pelanggan/${c.id}`} className="font-medium underline">{c.name}</Link>
                <span className="text-byfix-muted">{formatPhone(c.phone)}</span>
                <span className="text-sm text-byfix-muted">{SOURCES.find((s) => s.value === c.source)?.label} · {c.ticketCount} tiket</span>
                <span className="flex flex-wrap gap-1">{c.tags.map((t) => <Badge key={t}>{t}</Badge>)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
