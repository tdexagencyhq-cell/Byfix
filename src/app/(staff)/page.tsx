import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { requireStaff } from "@/server/session";
import { todaySummary } from "@/server/dashboard";
import { can } from "@/domain/permissions";
import { actionPhrases, greeting } from "@/domain/today";

export const dynamic = "force-dynamic";

export default async function Page() {
  const staff = await requireStaff();
  const now = new Date();
  const tickets = can(staff.roles, "ticket.view");
  const inbox = can(staff.roles, "inbox.use");
  const s = await todaySummary(now, staff.id, { tickets, inbox });
  const phrases = actionPhrases(s, { tickets, inbox });
  const kpis: { label: string; value: number }[] = [
    ...(tickets
      ? [
          { label: "Diterima hari ini", value: s.diterimaHariIni },
          { label: "Selesai hari ini", value: s.selesaiHariIni },
          { label: "Dalam proses", value: s.dalamProses },
        ]
      : []),
    ...(inbox ? [{ label: "Inbox belum diambil", value: s.inboxBelumDiambil }] : []),
  ];
  return (
    <main className="max-w-4xl">
      <h1 className="text-2xl font-semibold">{greeting(now, staff.name)}</h1>
      {phrases.length > 0 ? (
        <p className="mt-3 text-lg" data-testid="ringkasan">
          {phrases.map((p, i) => (
            <span key={p.key}>
              {i > 0 && <span className="text-byfix-muted"> · </span>}
              <Link href={p.href} className="underline decoration-byfix-red underline-offset-4 hover:text-byfix-red">
                {p.text}
              </Link>
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-3 text-lg text-byfix-success">Semua beres hari ini ✓</p>
      )}
      {kpis.length > 0 && (
        <ul className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpis.map((k) => (
            <li key={k.label}>
              <Card>
                <p className="text-sm text-byfix-muted">{k.label}</p>
                <p className="mt-2 text-3xl font-semibold">{k.value}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
