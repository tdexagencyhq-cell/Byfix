import Link from "next/link";
import { requireStaff } from "@/server/session";
import { listOpenDrafts } from "@/server/checkin";
import { Card } from "@/components/ui/Card";
import { AutoRefresh } from "./AutoRefresh";

export const dynamic = "force-dynamic";

const timeFmt = new Intl.DateTimeFormat("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });

export default async function Page() {
  await requireStaff("checkin.confirm");
  const drafts = await listOpenDrafts();
  return (
    <main className="space-y-4">
      <AutoRefresh />
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Kaunter</h1>
        <Link href="/kaunter/giliran" className="rounded-lg border border-byfix-border px-4 py-2 hover:bg-byfix-raised">Giliran</Link>
      </div>
      <p className="text-sm text-byfix-muted">Pendaftaran pelanggan menunggu pengesahan (dikemas kini setiap 10 saat).</p>
      {drafts.length === 0 ? (
        <Card>Tiada pendaftaran menunggu.</Card>
      ) : (
        <ul className="space-y-2">
          {drafts.map((d) => (
            <li key={d.id}>
              <Link href={`/kaunter/${d.id}`} className="flex min-h-14 items-center justify-between gap-4 rounded-xl border border-byfix-border bg-byfix-card px-5 py-3 hover:bg-byfix-raised">
                <span className="text-xl font-semibold text-byfix-red">{d.queueNo}</span>
                <span className="flex-1">{d.name} · {d.device}</span>
                <span className="text-sm text-byfix-muted">{timeFmt.format(d.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
