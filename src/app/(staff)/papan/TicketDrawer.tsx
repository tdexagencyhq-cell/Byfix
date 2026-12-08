"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatPhone } from "@/domain/phone";
import type { TicketStatus } from "@/domain/status";
import { addNoteAction, changeStatusAction, loadDrawerAction, type DrawerData } from "../tiket/[id]/actions";

const dtFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

export function TicketDrawer({ ticketId, onChanged }: { ticketId: string; onChanged: () => void }) {
  const [data, setData] = useState<DrawerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [to, setTo] = useState<TicketStatus | "">("");
  const [partsEta, setPartsEta] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const r = await loadDrawerAction(ticketId);
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, [ticketId]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (error) return <p role="alert" className="text-byfix-red">{error}</p>;
  if (!data) return <p className="text-byfix-muted">Memuatkan…</p>;

  async function saveNote() {
    setBusy(true);
    setError(null);
    const r = await addNoteAction(ticketId, note);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setNote("");
    setNoteOpen(false);
    await reload();
  }

  async function saveStatus() {
    if (!to || !data) return;
    setBusy(true);
    setError(null);
    const r = await changeStatusAction(ticketId, to, data.version, partsEta || undefined);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setStatusOpen(false);
    setTo("");
    await reload();
    onChanged();
  }

  const chosen = data.options.find((o) => o.to === to);
  const action = "inline-flex min-h-11 items-center justify-center rounded-lg border border-byfix-border px-4 text-base font-medium hover:bg-byfix-raised";
  return (
    <div className="space-y-4">
      <div>
        <p className="text-lg font-semibold">{data.number}</p>
        <p>{data.device}</p>
        <p className="text-byfix-muted">{data.customerName} · {formatPhone(data.phone)}</p>
        {data.tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1" aria-label="Tag pelanggan">{data.tags.map((g) => <Badge key={g} tone="red">{g}</Badge>)}</p>}
        <p className="mt-1 text-sm">Status: <strong>{data.statusLabel}</strong></p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {data.canInbox ? (
          <Link href={`/inbox?phone=${data.phone}`} className={action}>WhatsApp</Link>
        ) : (
          <a href={`https://wa.me/${data.phone}`} target="_blank" rel="noreferrer" className={action}>WhatsApp</a>
        )}
        <div className="relative">
          <a href={`tel:+${data.phone}`} className={`${action} w-full`}>Panggil</a>
          {data.altPhone && (
            <a href={`tel:+${data.altPhone}`} className="mt-1 block text-center text-sm text-byfix-muted underline">
              Nombor alternatif {formatPhone(data.altPhone)}
            </a>
          )}
        </div>
        <Button variant="secondary" onClick={() => setNoteOpen((v) => !v)} aria-expanded={noteOpen}>Nota</Button>
        <Button variant="secondary" onClick={() => setStatusOpen((v) => !v)} aria-expanded={statusOpen}>Tukar status</Button>
      </div>

      {noteOpen && (
        <div className="space-y-2">
          <label className="block text-sm text-byfix-muted">
            Nota dalaman
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="mt-1 block w-full rounded-lg border border-byfix-border bg-byfix-raised p-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
            />
          </label>
          <Button disabled={busy || !note.trim()} onClick={saveNote}>Simpan nota</Button>
        </div>
      )}

      {statusOpen && (
        <div className="space-y-2">
          <label className="block text-sm text-byfix-muted">
            Status baharu
            <select
              value={to}
              onChange={(e) => setTo(e.target.value as TicketStatus)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white"
            >
              <option value="">Pilih…</option>
              {data.options.map((o) => (
                <option key={o.to} value={o.to}>{o.label}</option>
              ))}
            </select>
          </label>
          {chosen?.needsPartsEta && (
            <label className="block text-sm text-byfix-muted">
              Anggaran part sampai
              <input
                type="date"
                value={partsEta}
                onChange={(e) => setPartsEta(e.target.value)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white"
              />
            </label>
          )}
          {chosen?.reason && <p className="text-sm text-byfix-warning">{chosen.reason}</p>}
          <Button disabled={busy || !to || !!chosen?.reason} onClick={saveStatus}>Simpan status</Button>
        </div>
      )}

      {error && <p role="alert" className="text-byfix-red">{error}</p>}

      <Link href={`/tiket/${data.id}`} className="inline-block text-byfix-white underline">Buka penuh</Link>

      <section aria-label="Aktiviti">
        <h3 className="mb-2 font-semibold">Aktiviti</h3>
        <ul className="space-y-2">
          {data.timeline.length === 0 && <li className="text-byfix-muted">Tiada aktiviti</li>}
          {data.timeline.map((t, i) => (
            <li key={i} className={`rounded-lg border bg-byfix-raised p-2 text-sm ${t.failed ? "border-byfix-red" : "border-byfix-border"}`}>
              <span className="block text-xs text-byfix-muted">{dtFmt.format(new Date(t.at))}</span>
              {t.text}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
