"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { WarningList, WarningModal } from "@/components/WarningModal";
import type { Warning } from "@/domain/warnings";
import { PhotoCapture } from "@/components/PhotoCapture";
import { QUOTE_TEMPLATES } from "@/content/quote-templates";
import { formatRM } from "@/domain/money";
import { QC_CHECKLIST_ITEMS, QC_OPTIONAL_ITEMS, QC_VALUES, QC_VALUE_LABEL } from "@/domain/qc";
import type { DeviceSecret } from "@/domain/password-vault";
import type { TicketStatus } from "@/domain/status";
import type { StatusOption } from "@/server/board";
import type { GradeOption } from "@/server/quotes";
import {
  addAfterPhotosAction,
  acknowledgeWarningAction,
  addNoteAction,
  overrideAfterPhotosAction,
  changeStatusAction,
  createQuoteAction,
  recordPaymentAction,
  resendMessageAction,
  revealPasswordAction,
  saveQcChecklistAction,
  staffDecideQuoteAction,
  withdrawQuoteAction,
} from "./actions";

const err = (m: string | null) => (m ? <p role="alert" className="mt-2 text-byfix-red">{m}</p> : null);

export function StatusPanel({ ticketId, version, options, canOverride }: { ticketId: string; version: number; options: StatusOption[]; canOverride: boolean }) {
  const [overriding, setOverriding] = useState<TicketStatus | null>(null);
  const router = useRouter();
  const [partsEta, setPartsEta] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(to: TicketStatus, overrideId?: string) {
    setBusy(true);
    setError(null);
    const r = await changeStatusAction(ticketId, to, version, partsEta || undefined, overrideId);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  if (options.length === 0) return <p className="text-byfix-muted">Tiada perubahan status lagi</p>;
  return (
    <div className="space-y-3">
      {options.some((o) => o.needsPartsEta) && (
        <Input label="Anggaran part sampai" type="date" value={partsEta} onChange={(e) => setPartsEta(e.target.value)} />
      )}
      <ul className="space-y-2">
        {options.map((o) => (
          <li key={o.to}>
            <Button disabled={busy || !!o.reason} onClick={() => go(o.to)}>{o.label}</Button>
            {o.reason && <span className="ml-3 text-sm text-byfix-warning">{o.reason}</span>}
            {o.guard && canOverride && <Button className="ml-3" variant="secondary" disabled={busy} onClick={() => setOverriding(o.to)}>Override</Button>}
          </li>
        ))}
      </ul>
      <WarningModal
        open={overriding !== null}
        message={options.find((o) => o.to === overriding)?.reason ?? ""}
        canOverride={canOverride}
        onCancel={() => setOverriding(null)}
        onOverride={async (reason) => {
          const to = overriding;
          if (!to) return null;
          const ov = await overrideAfterPhotosAction(ticketId, reason);
          if (!ov.ok) return ov.error;
          const r = await changeStatusAction(ticketId, to, version, partsEta || undefined, ov.overrideId);
          if (!r.ok) return r.error;
          setOverriding(null);
          router.refresh();
          return null;
        }}
      />
      {err(error)}
    </div>
  );
}

function describe(s: DeviceSecret): string {
  if (s.kind === "PATTERN") return `Corak: ${s.points.map((p) => p + 1).join(" → ")}`;
  return `${s.kind === "PIN" ? "PIN" : "Kata laluan"}: ${s.value}`;
}

export function PasswordReveal({ ticketId }: { ticketId: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function reveal() {
    setError(null);
    const r = await revealPasswordAction(ticketId);
    if (!r.ok) return setError(r.error);
    setShown(describe(r.secret));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(null), 30_000);
  }
  return (
    <div className="mt-3">
      {shown ? (
        <p role="status" className="rounded-lg border border-byfix-red bg-byfix-raised p-3 font-mono">{shown} <span className="text-xs text-byfix-muted">(hilang dalam 30 saat)</span></p>
      ) : (
        <Button variant="secondary" onClick={reveal}>Lihat password</Button>
      )}
      {err(error)}
    </div>
  );
}

export function NoteForm({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const r = await addNoteAction(ticketId, body);
    if (!r.ok) return setError(r.error);
    setBody("");
    setError(null);
    router.refresh();
  }
  return (
    <div>
      <Input label="Nota dalaman" value={body} onChange={(e) => setBody(e.target.value)} />
      <Button className="mt-2" variant="secondary" disabled={!body.trim()} onClick={save}>Simpan nota</Button>
      {err(error)}
    </div>
  );
}

export function AfterPhotos({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [keys, setKeys] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [captureKey, setCaptureKey] = useState(0);
  async function save() {
    const r = await addAfterPhotosAction(ticketId, keys);
    if (!r.ok) return setError(r.error);
    setError(null);
    setKeys([]);
    setCaptureKey((k) => k + 1);
    router.refresh();
  }
  return (
    <div className="space-y-3">
      <PhotoCapture key={captureKey} phase="AFTER" required={3} onChange={setKeys} />
      <Button disabled={keys.length === 0} onClick={save}>Simpan gambar SELEPAS</Button>
      {err(error)}
    </div>
  );
}

export function QuoteForm({ ticketId, gradeChoices }: { ticketId: string; gradeChoices: GradeOption[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<{ label: string; priceRm: string }[]>([]);
  const [media, setMedia] = useState<string[]>([]);
  const [grades, setGrades] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setRow = (i: number, p: Partial<{ label: string; priceRm: string }>) =>
    setRows((cur) => cur.map((r, n) => (n === i ? { ...r, ...p } : r)));
  const total = rows.reduce((a, r) => a + Math.round((Number(r.priceRm) || 0) * 100), 0);

  async function send() {
    setBusy(true);
    setError(null);
    const r = await createQuoteAction(ticketId, { items: rows, mediaKeys: media, gradeOptionIds: grades });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSent(r.autoApproved ? "Sebut harga dihantar dan diluluskan automatik (dalam had pelanggan); pelanggan dimaklumkan melalui WhatsApp." : "Sebut harga dihantar kepada pelanggan melalui WhatsApp.");
    setRows([]);
    setGrades([]);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Templat kerosakan">
        {QUOTE_TEMPLATES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setRows((cur) => [...cur, { label: t === "Lain-lain" ? "" : t, priceRm: "" }])}
            className="min-h-11 rounded-full border border-byfix-border px-4 hover:border-byfix-red"
          >
            {t}
          </button>
        ))}
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Input label={`Kerosakan ${i + 1}`} value={r.label} onChange={(e) => setRow(i, { label: e.target.value })} />
          </div>
          <div className="w-36">
            <Input label={`Harga ${i + 1} (RM)`} inputMode="decimal" value={r.priceRm} onChange={(e) => setRow(i, { priceRm: e.target.value })} />
          </div>
          <Button variant="secondary" aria-label={`Buang kerosakan ${i + 1}`} onClick={() => setRows((cur) => cur.filter((_, n) => n !== i))}>Buang</Button>
        </div>
      ))}
      {rows.length > 0 && <p>Jumlah tambahan: <strong>{formatRM(total)}</strong></p>}

      {gradeChoices.length > 0 && (
        <fieldset className="rounded-lg border border-byfix-border p-3">
          <legend className="px-1 text-sm text-byfix-muted">Pilihan gred untuk pelanggan (pilihan, harga ini ganti jumlah di atas)</legend>
          {gradeChoices.map((g) => (
            <label key={g.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={grades.includes(g.id)}
                onChange={(e) => setGrades((cur) => (e.target.checked ? [...cur, g.id] : cur.filter((x) => x !== g.id)))}
              />
              {g.repairType}{g.grade ? ` ${g.grade}` : ""} · {formatRM(g.priceSen)} · jaminan {g.warrantyMonths} bulan
            </label>
          ))}
        </fieldset>
      )}

      <div>
        <p className="mb-1 text-sm text-byfix-muted">Gambar / bukti (pilihan)</p>
        <PhotoCapture phase="QUOTE" required={6} onChange={setMedia} />
      </div>
      <Button disabled={busy || rows.length === 0} onClick={send}>Hantar sebut harga</Button>
      {err(error)}
      {sent && (
        <p role="status" className="text-byfix-success">{sent}</p>
      )}
    </div>
  );
}

const METHODS = [
  ["TUNAI", "Tunai"],
  ["KAD", "Kad"],
  ["QR", "QR"],
  ["TRANSFER", "Transfer"],
] as const;

export function PaymentForm({ ticketId, balanceSen, needsTest }: { ticketId: string; balanceSen: number; needsTest: boolean }) {
  const router = useRouter();
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("TUNAI");
  const [amount, setAmount] = useState((balanceSen / 100).toFixed(2));
  const [tested, setTested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const r = await recordPaymentAction(ticketId, { method, amountRm: amount, testedInFrontOfCustomer: tested });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <div className="max-w-sm space-y-3">
      <label className="block text-sm text-byfix-muted">
        Kaedah bayaran
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as typeof method)}
          className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white"
        >
          {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <Input label="Jumlah dibayar (RM)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={tested} onChange={(e) => setTested(e.target.checked)} />
        Fon telah diuji di depan pelanggan{needsTest ? " (wajib)" : ""}
      </label>
      <Button disabled={busy} onClick={save}>Rekod bayaran</Button>
      {err(error)}
    </div>
  );
}

export function QuoteStaffActions({ ticketId, quoteId, options }: { ticketId: string; quoteId: string; options: { id: string; label: string }[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [optionId, setOptionId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => ReturnType<typeof withdrawQuoteAction>) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-byfix-border p-3">
      <Input label="Nota (wajib), cth: dipersetujui melalui panggilan" value={note} onChange={(e) => setNote(e.target.value)} />
      {options.length > 0 && (
        <label className="block text-sm text-byfix-muted">
          Pilihan pelanggan (untuk SETUJU)
          <select value={optionId} onChange={(e) => setOptionId(e.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white">
            <option value="">Pilih…</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !note.trim()} onClick={() => run(() => staffDecideQuoteAction(ticketId, quoteId, "SETUJU", note, optionId || null))}>Rekod SETUJU</Button>
        <Button variant="secondary" disabled={busy || !note.trim()} onClick={() => run(() => staffDecideQuoteAction(ticketId, quoteId, "TOLAK", note, null))}>Rekod TOLAK</Button>
        <Button variant="secondary" disabled={busy || !note.trim()} onClick={() => run(() => withdrawQuoteAction(ticketId, quoteId, note))}>Tarik balik sebut harga</Button>
      </div>
      {err(error)}
    </div>
  );
}

export function ResendButton({ ticketId, messageId }: { ticketId: string; messageId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const r = await resendMessageAction(ticketId, messageId);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (!r.sent) setError("Masih gagal dihantar");
    router.refresh();
  }
  return (
    <>
      <Button variant="secondary" className="ml-2 min-h-9 px-3 text-sm" disabled={busy} onClick={go}>Hantar semula</Button>
      {err(error)}
    </>
  );
}

export function TicketWarnings({ ticketId, warnings, acked }: { ticketId: string; warnings: Warning[]; acked: string[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  async function ack(code: string) {
    const r = await acknowledgeWarningAction(ticketId, code);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <WarningList warnings={warnings} acked={acked} onAck={ack} />
      {err(error)}
    </div>
  );
}

/** Post-repair test checklist (QC). Required before Siap diambil; never overridable. */
export function QcChecklist({ ticketId, initial }: { ticketId: string; initial: Record<string, string> | null }) {
  const router = useRouter();
  const [items, setItems] = useState<Record<string, string>>(initial ?? {});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(initial !== null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError(null);
    const r = await saveQcChecklistAction(ticketId, items);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSaved(true);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm text-byfix-muted">Uji setiap fungsi selepas repair sebelum Siap diambil.</p>
        <Button variant="secondary" onClick={() => { setSaved(false); setItems(Object.fromEntries(QC_CHECKLIST_ITEMS.map((k) => [k, "OK"]))); }}>Semua OK</Button>
      </div>
      {QC_CHECKLIST_ITEMS.map((k) => (
        <fieldset key={k} className="flex flex-wrap items-center gap-3 border-t border-byfix-border pt-2">
          <legend className="sr-only">{k}</legend>
          <span className="w-40">{k}</span>
          {QC_VALUES.filter((v) => v !== "TIADA" || QC_OPTIONAL_ITEMS.includes(k)).map((v) => (
            <label key={v} className="flex min-h-11 items-center gap-2">
              <input type="radio" name={`qc-${k}`} className="accent-[#E30613]" aria-label={`${k}: ${QC_VALUE_LABEL[v]}`} checked={items[k] === v} onChange={() => { setSaved(false); setItems((c) => ({ ...c, [k]: v })); }} />
              {QC_VALUE_LABEL[v]}
            </label>
          ))}
        </fieldset>
      ))}
      <Button disabled={busy} onClick={save}>Simpan semakan</Button>
      {saved && <p role="status" className="text-byfix-success">Semakan selepas repair disimpan</p>}
      {err(error)}
    </div>
  );
}
