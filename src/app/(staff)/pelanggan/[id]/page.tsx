import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/session";
import { viewCustomerProfile } from "@/server/crm";
import { can } from "@/domain/permissions";
import { formatRM } from "@/domain/money";
import { formatPhone } from "@/domain/phone";
import { STATUS_LABEL } from "@/domain/status";
import { SOURCES } from "@/domain/checkin";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { TagEditor } from "./TagEditor";
import { ProfileCard } from "./ProfileCard";

export const dynamic = "force-dynamic";

const dFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("customer.view");
  const { id } = await params;
  // Audit entry (PDPA) is written inside viewCustomerProfile.
  const c = await viewCustomerProfile(id, staff.id);
  if (!c) notFound();
  const sourceLabel = SOURCES.find((s) => s.value === c.source)?.label ?? c.source;

  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pelanggan" className="text-byfix-muted underline">← Pelanggan</Link>
        <h1 className="text-2xl font-semibold">{c.name}</h1>
        {can(staff.roles, "customer.export") && <Link href={`/pelanggan/${c.id}/data`} className="ml-auto underline">Data peribadi</Link>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <ProfileCard
            customerId={c.id}
            initial={{ name: c.name, email: c.email, address: c.address }}
            phone={formatPhone(c.phone)}
            source={`${sourceLabel}${c.source === "LAIN_LAIN" && c.sourceOther ? ` (${c.sourceOther})` : ""}`}
            since={dFmt.format(c.createdAt)}
            editable={can(staff.roles, "customer.edit")}
          />
        </Card>
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold">Ringkasan</h2>
          <p>Jumlah lawatan: <strong data-testid="visit-count">{c.visitCount}</strong></p>
          <p>Jumlah dibelanja: <strong data-testid="total-spent">{formatRM(c.totalSpentSen)}</strong></p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Tag</h2>
        <TagEditor customerId={c.id} initial={c.tags} editable={can(staff.roles, "customer.tag")} />
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Peranti</h2>
        {c.devices.length === 0 ? <p className="text-byfix-muted">Tiada peranti</p> : (
          <ul className="space-y-1">
            {c.devices.map((d) => (
              <li key={`${d.brand}|${d.model}|${d.imei ?? ""}`}>{d.brand} {d.model}{d.imei ? ` · IMEI ${d.imei}` : ""}</li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Sejarah tiket</h2>
        {c.tickets.length === 0 ? <p className="text-byfix-muted">Tiada tiket</p> : (
          <ul className="divide-y divide-byfix-border">
            {c.tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                <Link href={`/tiket/${t.id}`} className="font-medium underline">{t.number}</Link>
                <span>{t.brand} {t.model}</span>
                <Badge tone={t.status === "SELESAI" ? "success" : "neutral"}>{STATUS_LABEL[t.status]}</Badge>
                <span className="text-byfix-muted">{dFmt.format(t.createdAt)}</span>
                <span className="ml-auto">
                  {t.paymentSen !== null ? `Dibayar ${formatRM(t.paymentSen)}` : t.agreedSen !== null ? `Dipersetujui ${formatRM(t.agreedSen)}` : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
