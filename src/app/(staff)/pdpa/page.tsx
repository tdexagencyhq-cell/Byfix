import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { consentStats, incidentDeadlines } from "@/server/pdpa";
import { completeDataRequestAction, createDataRequestAction, createIncidentAction, updateIncidentAction } from "./actions";

export const dynamic = "force-dynamic";

const dFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
const KIND_LABEL = { ACCESS: "Akses", CORRECTION: "Pembetulan", WITHDRAW_MARKETING: "Tarik balik pemasaran" } as const;

function countdown(by: Date, now: number): { text: string; late: boolean } {
  const ms = by.getTime() - now;
  const h = Math.floor(Math.abs(ms) / 3600e3);
  const text = h >= 48 ? `${Math.floor(h / 24)} hari ${h % 24} jam` : `${h} jam ${Math.floor((Math.abs(ms) % 3600e3) / 60e3)} min`;
  return ms < 0 ? { text: `Lewat ${text}`, late: true } : { text: `Baki ${text}`, late: false };
}

export default async function PdpaPage() {
  await requireStaff("pdpa.manage");
  const now = Date.now();
  const [incidents, requests, stats] = await Promise.all([
    prisma.incident.findMany({ orderBy: { discoveredAt: "desc" }, take: 100 }),
    prisma.dataRequest.findMany({ orderBy: { receivedAt: "desc" }, take: 100, include: { customer: { select: { name: true, phone: true } } } }),
    consentStats(),
  ]);
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-semibold">PDPA</h1>

      <Card>
        <h2 className="text-xl font-semibold">Persetujuan pemasaran</h2>
        <p className="mt-2">Bersetuju: <strong data-testid="consent-granted">{stats.granted}</strong> · Tidak bersetuju: <strong data-testid="consent-not">{stats.notGranted}</strong></p>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-xl font-semibold">Insiden pelanggaran data</h2>
        <p className="text-sm text-byfix-muted">Maklumkan Pesuruhjaya dalam 72 jam; maklumkan pelanggan terjejas dalam 7 hari selepas itu jika ada kemudaratan ketara.</p>
        {incidents.length === 0 && <p className="text-byfix-muted">Tiada insiden</p>}
        <ul className="divide-y divide-byfix-border">
          {incidents.map((i) => {
            const d = incidentDeadlines(i);
            const c = i.commissionerNotifiedAt ? null : countdown(d.commissionerBy, now);
            const s = d.subjectsBy && !i.subjectsNotifiedAt && i.significantHarm ? countdown(d.subjectsBy, now) : null;
            return (
              <li key={i.id} className="space-y-2 py-4">
                <p className="font-medium">{i.description}</p>
                <p className="text-sm text-byfix-muted">Ditemui {dFmt.format(i.discoveredAt)} · {i.affectedCount} terjejas · {i.significantHarm ? "Kemudaratan ketara" : "Tiada kemudaratan ketara"}</p>
                <p className="text-sm">
                  Pesuruhjaya: {i.commissionerNotifiedAt ? <Badge tone="success">Dimaklumkan {dFmt.format(i.commissionerNotifiedAt)}</Badge> : <Badge tone={c!.late ? "warning" : "neutral"}>{c!.text} (sebelum {dFmt.format(d.commissionerBy)})</Badge>}
                </p>
                {d.subjectsBy && (
                  <p className="text-sm">
                    Pelanggan: {i.subjectsNotifiedAt ? <Badge tone="success">Dimaklumkan {dFmt.format(i.subjectsNotifiedAt)}</Badge> : s ? <Badge tone={s.late ? "warning" : "neutral"}>{s.text} (sebelum {dFmt.format(d.subjectsBy)})</Badge> : <span className="text-byfix-muted">Tidak diperlukan (tiada kemudaratan ketara)</span>}
                  </p>
                )}
                <form action={updateIncidentAction} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={i.id} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="significantHarm" defaultChecked={i.significantHarm} /> Kemudaratan ketara</label>
                  {!i.commissionerNotifiedAt && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="markCommissioner" value="1" /> Pesuruhjaya telah dimaklumkan</label>}
                  {i.commissionerNotifiedAt && !i.subjectsNotifiedAt && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="markSubjects" value="1" /> Pelanggan telah dimaklumkan</label>}
                  {(!i.commissionerNotifiedAt || !i.subjectsNotifiedAt) && <label className="flex items-center gap-2 text-sm">Masa dimaklumkan (jika bukan sekarang) <input type="datetime-local" name="notifiedAt" className="min-h-11 rounded-lg border border-byfix-border bg-byfix-raised px-2 text-byfix-white" /></label>}
                  <Button type="submit" variant="secondary">Kemas kini</Button>
                </form>
              </li>
            );
          })}
        </ul>
        <form action={createIncidentAction} className="grid gap-3 border-t border-byfix-border pt-4 md:grid-cols-2">
          <h3 className="text-lg font-semibold md:col-span-2">Rekod insiden baharu</h3>
          <Input label="Tarikh & masa ditemui" name="discoveredAt" type="datetime-local" required />
          <Input label="Bilangan terjejas" name="affectedCount" type="number" min={0} defaultValue={0} required />
          <div className="md:col-span-2"><Input label="Penerangan" name="description" maxLength={2000} required /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="significantHarm" /> Kemudaratan ketara</label>
          <div><Button type="submit">Simpan insiden</Button></div>
        </form>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-xl font-semibold">Permintaan data</h2>
        {requests.length === 0 && <p className="text-byfix-muted">Tiada permintaan</p>}
        <ul className="divide-y divide-byfix-border">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="font-medium">{r.customer.name}</span>
              <span className="text-byfix-muted">{r.customer.phone}</span>
              <Badge>{KIND_LABEL[r.kind]}</Badge>
              <span className="text-sm text-byfix-muted">Diterima {dFmt.format(r.receivedAt)}</span>
              {r.completedAt ? <Badge tone="success">Selesai {dFmt.format(r.completedAt)}</Badge> : (
                <form action={completeDataRequestAction} className="ml-auto">
                  <input type="hidden" name="id" value={r.id} />
                  <Button type="submit" variant="secondary">Tandakan selesai</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form action={createDataRequestAction} className="grid gap-3 border-t border-byfix-border pt-4 md:grid-cols-2">
          <h3 className="text-lg font-semibold md:col-span-2">Rekod permintaan baharu</h3>
          <Input label="Telefon pelanggan" name="phone" inputMode="tel" required />
          <label className="block text-sm text-byfix-muted">Jenis
            <select name="kind" className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white">
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <Input label="Tarikh & masa diterima" name="receivedAt" type="datetime-local" />
          <div className="self-end"><Button type="submit">Simpan permintaan</Button></div>
        </form>
      </Card>
    </main>
  );
}
