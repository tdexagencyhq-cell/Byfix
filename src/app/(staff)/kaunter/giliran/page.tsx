import Link from "next/link";
import { requireStaff } from "@/server/session";
import { listQueueToday } from "@/server/queue";
import { Card } from "@/components/ui/Card";
import { AutoRefresh } from "../AutoRefresh";
import { CallNextButton } from "./CallNextButton";

export const dynamic = "force-dynamic";

const LABEL = { MENUNGGU: "Menunggu", DILAYAN: "Sedang dilayan", SELESAI: "Selesai" } as const;
const timeFmt = new Intl.DateTimeFormat("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });

export default async function Page() {
  await requireStaff("checkin.confirm");
  const entries = await listQueueToday();
  return (
    <main className="space-y-4">
      <AutoRefresh everyMs={5_000} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Giliran hari ini</h1>
        <Link href="/kaunter" className="text-byfix-muted underline">Kembali ke kaunter</Link>
      </div>
      <CallNextButton />
      {entries.length === 0 ? (
        <Card>Tiada giliran hari ini.</Card>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <li
              key={e.id}
              data-status={e.status}
              className={`flex min-h-14 items-center justify-between gap-4 rounded-xl border bg-byfix-card px-5 py-3 ${e.status === "DILAYAN" ? "border-byfix-red" : "border-byfix-border"}`}
            >
              <span className="text-xl font-semibold text-byfix-red">{e.number}</span>
              <span className="flex-1">{LABEL[e.status]}</span>
              <span className="text-sm text-byfix-muted">{timeFmt.format(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
