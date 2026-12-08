"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatPhone } from "@/domain/phone";
import { STATUS_LABEL, type TicketStatus } from "@/domain/status";
import { searchAction } from "@/app/(staff)/pelanggan/actions";
import type { SearchResults } from "@/server/crm";

export function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await searchAction(q);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.directTicketId) {
      setRes(null);
      setQ("");
      return router.push(`/tiket/${r.directTicketId}`);
    }
    setRes(r);
  }
  const close = () => setRes(null);

  return (
    <div className="relative">
      <form role="search" onSubmit={submit}>
        <input
          type="search"
          aria-label="Carian global"
          placeholder="Cari telefon / IMEI / no. tiket / nama"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 w-72 rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
        />
      </form>
      {(res || error || busy) && (
        <div role="region" aria-label="Keputusan carian" className="absolute right-0 z-30 mt-2 max-h-96 w-96 overflow-auto rounded-xl border border-byfix-border bg-byfix-card p-3 shadow-lg">
          {busy && <p className="text-byfix-muted">Mencari…</p>}
          {error && <p role="alert" className="text-byfix-red">{error}</p>}
          {res && res.customers.length === 0 && res.tickets.length === 0 && <p className="text-byfix-muted">Tiada keputusan</p>}
          {res && res.customers.length > 0 && (
            <ul aria-label="Pelanggan" className="space-y-1">
              {res.customers.map((c) => (
                <li key={c.id}>
                  <Link href={`/pelanggan/${c.id}`} onClick={close} className="block rounded-lg px-3 py-2 hover:bg-byfix-raised">
                    <span className="font-medium">{c.name}</span> · {formatPhone(c.phone)}
                    <span className="block text-sm text-byfix-muted">{c.ticketCount} tiket</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {res && res.tickets.length > 0 && (
            <ul aria-label="Tiket" className="space-y-1">
              {res.tickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/tiket/${t.id}`} onClick={close} className="block rounded-lg px-3 py-2 hover:bg-byfix-raised">
                    <span className="font-medium">{t.number}</span> · {t.device}
                    <span className="block text-sm text-byfix-muted">{t.customerName} · {STATUS_LABEL[t.status as TicketStatus]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {res && (
            <button type="button" onClick={close} className="mt-2 text-sm text-byfix-muted underline">Tutup</button>
          )}
        </div>
      )}
    </div>
  );
}
