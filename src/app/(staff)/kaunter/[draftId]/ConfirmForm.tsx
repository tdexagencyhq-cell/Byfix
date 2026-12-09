"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PhotoCapture } from "@/components/PhotoCapture";
import { ImeiScanner } from "@/components/ImeiScanner";
import { CHECKLIST_ITEMS, DEPOSIT_METHODS, WARRANTY_OPTIONS } from "@/domain/checkin";
import { formatRM } from "@/domain/money";
import { formatPhone } from "@/domain/phone";
import type { DraftView } from "@/server/checkin";
import { WarningList, WarningModal } from "@/components/WarningModal";
import type { Warning } from "@/domain/warnings";
import { confirmCheckinAction, draftWarningsAction, overrideBeforePhotosAction } from "../actions";

export type PriceOption = {
  id: string;
  repairType: string;
  grade: string | null;
  priceSen: number;
  warrantyMonths: number;
  /** Present only for OWNER/MANAGER. */
  marginSen: number | null;
};

type DraftJson = Omit<DraftView, "createdAt" | "signatureUrl"> & { createdAt: string };

const CHECK_VALUES = [
  ["OK", "OK"],
  ["ROSAK", "Rosak"],
  ["TAK_DAPAT_DIUJI", "Tak dapat diuji"],
] as const;
const field = "mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none";

export function ConfirmForm({
  draft,
  signatureUrl,
  options,
  techs,
  seeCost,
  warnings: initialWarnings,
  canOverride,
}: {
  draft: DraftJson;
  signatureUrl: string;
  options: PriceOption[];
  techs: { id: string; name: string }[];
  seeCost: boolean;
  warnings: Warning[];
  canOverride: boolean;
}) {
  const [warnings, setWarnings] = useState(initialWarnings);
  const [acked, setAcked] = useState<string[]>([]);
  const [overrideId, setOverrideId] = useState<string | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [priceItemId, setPriceItemId] = useState<string | null>(null);
  const [warranty, setWarranty] = useState(3);
  const [techId, setTechId] = useState("");
  const [eta, setEta] = useState("");
  const [depositRm, setDepositRm] = useState("");
  const [depositMethod, setDepositMethod] = useState("");
  const [imei, setImei] = useState("");
  const [checklist, setChecklist] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [linkInPerson, setLinkInPerson] = useState(false);
  const [updateProfile, setUpdateProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ number: string } | null>(null);

  const groups = Array.from(new Set(options.map((o) => o.repairType)));

  function pick(o: PriceOption | null) {
    setPriceItemId(o?.id ?? null);
    if (o && (WARRANTY_OPTIONS as readonly number[]).includes(o.warrantyMonths)) setWarranty(o.warrantyMonths);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await confirmCheckinAction(draft.id, {
        priceItemId, warrantyMonths: warranty, assignedTechId: techId, etaLocal: eta, depositRm, depositMethod,
        imei, checklist, beforePhotoKeys: photos, linkInPerson,
        overrideId: overrideId ?? undefined, warningCodes: acked, updateProfile,
      });
      if (r.ok) setResult({ number: r.number });
      else setError(r.error);
    } catch {
      setError("Gagal menyimpan tiket, sila cuba lagi");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <Card className="space-y-3">
        <h1 className="text-2xl font-semibold">Tiket {result.number}</h1>
        <p data-testid="ticket-number" className="text-3xl font-bold text-byfix-red">{result.number}</p>
        <p>Tiket dihantar ke WhatsApp pelanggan</p>
        <p className="text-byfix-muted">Caj diagnosis {formatRM(draft.diagnosisFeeSen)} — dikecualikan jika repair diteruskan.</p>
        <Link href="/kaunter" className="inline-flex min-h-11 items-center rounded-lg border border-byfix-border px-5">Kembali ke senarai</Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Giliran {draft.queueNo}</h1>

      <Card className="grid gap-2 sm:grid-cols-2">
        <p><span className="text-byfix-muted">Nama: </span>{draft.name}</p>
        <p><span className="text-byfix-muted">Telefon: </span>{formatPhone(draft.phone)}</p>
        {draft.email && <p><span className="text-byfix-muted">Emel: </span>{draft.email}</p>}
        {draft.address && <p><span className="text-byfix-muted">Alamat: </span>{draft.address}</p>}
        {draft.source && <p><span className="text-byfix-muted">Sumber: </span>{draft.source}{draft.sourceOther ? ` (${draft.sourceOther})` : ""}</p>}
        <p><span className="text-byfix-muted">Peranti: </span>{draft.brand} {draft.model}</p>
        <p><span className="text-byfix-muted">Masalah: </span>{draft.problems.join(", ")}</p>
        {draft.howDamaged && <p><span className="text-byfix-muted">Punca: </span>{draft.howDamaged}</p>}
        <p><span className="text-byfix-muted">Masuk air: </span>{draft.wasWet === null ? "Tak pasti" : draft.wasWet ? "Ya" : "Tidak"}</p>
        {draft.altPhone && <p><span className="text-byfix-muted">No. alternatif: </span>{formatPhone(draft.altPhone)} ({draft.altRelation})</p>}
        {draft.autoApproveLimitSen != null && <p><span className="text-byfix-muted">Kerja tambahan tanpa hubungi sehingga: </span>{formatRM(draft.autoApproveLimitSen)}</p>}
        <p><span className="text-byfix-muted">Password: </span>{draft.passwordMode === "TIDAK_BERI" ? "Tidak diberi (uji depan pelanggan)" : "Diberi (disimpan selamat)"}</p>
        <p><span className="text-byfix-muted">Promosi WhatsApp: </span>{draft.consentMarketing ? "Setuju" : "Tidak"}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL, not a static asset */}
        <img src={signatureUrl} alt="Tandatangan pelanggan" className="col-span-full h-24 w-60 rounded bg-white object-contain" />
      </Card>

      <WarningList warnings={warnings} acked={acked} onAck={(c) => setAcked((a) => (a.includes(c) ? a : [...a, c]))} />

      {draft.existingCustomer && (
        <Card className="space-y-2 border-byfix-warning">
          {draft.verified ? (
            <p className="text-byfix-success">Pelanggan disahkan melalui kod WhatsApp: {draft.existingCustomer.name}</p>
          ) : (
            <>
              <p className="text-byfix-warning">Nombor ini sudah berdaftar ({draft.existingCustomer.name}) tetapi pelanggan tidak mengesahkan kod.</p>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[#E30613]" checked={linkInPerson} onChange={(e) => setLinkInPerson(e.target.checked)} />
                Saya sahkan identiti pelanggan secara bersemuka dan pautkan ke rekod sedia ada (dicatat)
              </label>
            </>
          )}
          {draft.existingCustomer.profileDiffs.length > 0 && (
            <div className="space-y-2 rounded-lg border border-byfix-border p-3" data-testid="profile-diffs">
              <p className="font-medium">Butiran yang ditaip berbeza dengan profil tersimpan</p>
              <table className="w-full text-left text-sm">
                <thead className="text-byfix-muted"><tr><th className="py-1">Medan</th><th>Profil tersimpan</th><th>Ditaip hari ini</th></tr></thead>
                <tbody>
                  {draft.existingCustomer.profileDiffs.map((d) => (
                    <tr key={d.field} className="border-t border-byfix-border"><td className="py-1">{d.label}</td><td>{d.stored ?? "—"}</td><td>{d.typed}</td></tr>
                  ))}
                </tbody>
              </table>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[#E30613]" checked={updateProfile} onChange={(e) => setUpdateProfile(e.target.checked)} />
                Kemas kini profil dengan butiran yang ditaip (dicatat)
              </label>
              {!updateProfile && <p className="text-sm text-byfix-muted">Jika tidak ditanda, profil tersimpan dikekalkan.</p>}
            </div>
          )}
          {draft.existingCustomer.tags.length > 0 && (
            <p className="flex flex-wrap gap-1" aria-label="Tag pelanggan">{draft.existingCustomer.tags.map((g) => <Badge key={g} tone="red">{g}</Badge>)}</p>
          )}
          {draft.existingCustomer.activeTicketNumbers.length > 0 && (
            <p className="text-byfix-warning">Repair dalam proses: {draft.existingCustomer.activeTicketNumbers.join(", ")}</p>
          )}
        </Card>
      )}

      <Card className="space-y-4">
        <h2 className="text-lg font-medium">Harga</h2>
        {groups.length === 0 && <p className="text-byfix-muted">Tiada harga dalam senarai untuk model ini.</p>}
        {groups.map((g) => (
          <div key={g} className="space-y-2">
            <p className="text-sm text-byfix-muted">{g}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {options.filter((o) => o.repairType === g).map((o) => (
                <label key={o.id} className={`block cursor-pointer rounded-xl border p-4 ${priceItemId === o.id ? "border-byfix-red bg-byfix-raised" : "border-byfix-border"}`}>
                  <input type="radio" name="price" className="mr-3 accent-[#E30613]" checked={priceItemId === o.id} onChange={() => pick(o)} />
                  {o.grade ?? o.repairType} · {formatRM(o.priceSen)} · Jaminan {o.warrantyMonths} bulan
                  {seeCost && o.marginSen != null && <span className="mt-1 block text-sm text-byfix-muted">Margin {formatRM(o.marginSen)}</span>}
                </label>
              ))}
            </div>
          </div>
        ))}
        <label className={`block cursor-pointer rounded-xl border p-4 ${priceItemId === null ? "border-byfix-red bg-byfix-raised" : "border-byfix-border"}`}>
          <input type="radio" name="price" className="mr-3 accent-[#E30613]" checked={priceItemId === null} onChange={() => pick(null)} />
          Selepas diagnosis
        </label>
        <p data-testid="fee-line">Caj diagnosis: {formatRM(draft.diagnosisFeeSen)} — dikecualikan jika repair diteruskan.</p>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-byfix-muted">
          Juruteknik
          <select className={field} value={techId} onChange={(e) => setTechId(e.target.value)}>
            <option value="">Belum ditetapkan</option>
            {techs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <Input label="Anggaran siap" type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} />
        <label className="block text-sm text-byfix-muted">
          Jaminan (bulan)
          <select className={field} value={warranty} onChange={(e) => setWarranty(Number(e.target.value))}>
            {WARRANTY_OPTIONS.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Deposit (RM)" inputMode="decimal" value={depositRm} onChange={(e) => setDepositRm(e.target.value)} />
          <label className="block text-sm text-byfix-muted">
            Kaedah deposit
            <select className={field} value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)}>
              <option value="">Pilih…</option>
              {DEPOSIT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
      </Card>

      <Card><ImeiScanner onResult={(v) => { setImei(v); void draftWarningsAction(draft.id, v).then(setWarnings).catch(() => undefined); }} /></Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Senarai semak keadaan</h2>
          <Button variant="secondary" onClick={() => setChecklist(Object.fromEntries(CHECKLIST_ITEMS.map((k) => [k, "OK"])))}>Semua OK</Button>
        </div>
        {CHECKLIST_ITEMS.map((k) => (
          <fieldset key={k} className="flex flex-wrap items-center gap-3 border-t border-byfix-border pt-2">
            <legend className="sr-only">{k}</legend>
            <span className="w-44">{k}</span>
            {CHECK_VALUES.map(([v, l]) => (
              <label key={v} className="flex min-h-11 items-center gap-2">
                <input type="radio" name={`chk-${k}`} className="accent-[#E30613]" aria-label={`${k}: ${l}`} checked={checklist[k] === v} onChange={() => setChecklist((c) => ({ ...c, [k]: v }))} />
                {l}
              </label>
            ))}
          </fieldset>
        ))}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-medium">Gambar SEBELUM (3)</h2>
        <PhotoCapture phase="BEFORE" required={3} onChange={setPhotos} />
      </Card>

      {error && <p role="alert" className="text-byfix-red">{error}</p>}
      {overrideId && <p className="text-byfix-warning">Override gambar SEBELUM aktif (sah 10 minit, sekali guna)</p>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={submit} disabled={(photos.length < 3 && !(overrideId && photos.length > 0)) || busy}>Simpan tiket</Button>
        {photos.length < 3 && !overrideId && <Button variant="secondary" onClick={() => setOverrideOpen(true)}>Tak dapat ambil 3 gambar?</Button>}
      </div>
      <WarningModal
        open={overrideOpen}
        message="Ambil 3 gambar SEBELUM dahulu"
        canOverride={canOverride}
        onCancel={() => setOverrideOpen(false)}
        onOverride={async (reason) => {
          const r = await overrideBeforePhotosAction(reason);
          if (!r.ok) return r.error;
          setOverrideId(r.overrideId);
          setOverrideOpen(false);
          return null;
        }}
      />
    </div>
  );
}
