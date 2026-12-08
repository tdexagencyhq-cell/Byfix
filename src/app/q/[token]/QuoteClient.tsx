"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { formatRM } from "@/domain/money";
import { maskPhone } from "@/domain/phone";
import type { PublicQuoteView } from "@/server/quotes";
import { decideQuoteAction } from "./actions";

type View = Omit<PublicQuoteView, "decidedAt"> & { decidedAt: string | null };
type Decision = "SETUJU" | "TOLAK" | "NAK_BERCAKAP";

const dtFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
const btn = "flex min-h-14 w-full items-center justify-center rounded-lg px-5 text-lg font-semibold disabled:opacity-50";

export function QuoteClient({ view, signedN, knownPhone }: { view: View; signedN: string | null; knownPhone: string | null }) {
  const [optionId, setOptionId] = useState<string | null>(view.chosenOptionId);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wantsCall, setWantsCall] = useState(view.wantsCall);
  const [done, setDone] = useState<{ decision: Decision } | null>(null);

  const chosen = view.options.find((o) => o.id === optionId);
  const extra = chosen ? chosen.priceSen : view.extraSen;
  const needsChoice = view.options.length > 0;
  const decided = view.decision !== null || done?.decision === "SETUJU" || done?.decision === "TOLAK";

  async function act(decision: Decision) {
    setBusy(true);
    setError(null);
    const r = await decideQuoteAction(view.token, decision, { signedN, typedPhone: typed, optionId });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (decision === "NAK_BERCAKAP") return setWantsCall(true);
    if (!r.changed) return window.location.reload(); // someone else decided first: show their result
    setDone({ decision });
  }

  const by = view.decidedBy ?? "";
  if ((view.decision !== null && by.startsWith("tarik:")) || (view.decision === null && !view.active && by !== "auto")) {
    return (
      <Card>
        <h1 className="text-xl font-semibold">{view.device}</h1>
        <p className="mt-3" role="status">Sebut harga ini tidak lagi aktif</p>
      </Card>
    );
  }
  if (view.decision !== null || view.decidedBy === "auto") {
    return (
      <Card>
        <h1 className="text-xl font-semibold">{view.device}</h1>
        <p className="mt-3" role="status">
          {view.decidedBy === "auto"
            ? "Kerosakan tambahan ini telah diluluskan secara automatik."
            : `Keputusan telah dibuat oleh ${by.startsWith("staf:") ? "staf kedai" : maskPhone(by)} pada ${view.decidedAt ? dtFmt.format(new Date(view.decidedAt)) : ""}`}
        </p>
      </Card>
    );
  }
  if (done) {
    return (
      <Card>
        <h1 className="text-xl font-semibold">Terima kasih</h1>
        <p className="mt-3" role="status">
          {done.decision === "SETUJU" ? "Anda telah bersetuju. Kami akan teruskan pembaikan." : "Anda menolak. Kami akan teruskan kerja asal sahaja."}
        </p>
      </Card>
    );
  }

  const baseKnown = view.baseSen !== null;
  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-byfix-muted">Tiket {view.ticketNumber}</p>
        <h1 className="text-xl font-semibold">{view.device}</h1>
        <p className="mt-2 text-byfix-muted">Kami menjumpai kerosakan tambahan. Sila semak dan beri keputusan anda.</p>
      </Card>

      {view.mediaUrls.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {view.mediaUrls.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt="Gambar kerosakan" className="w-full rounded-lg border border-byfix-border object-cover" />
          ))}
        </div>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Kerosakan tambahan</h2>
        <ul className="space-y-1">
          {view.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-2">
              <span>{i.label}</span>
              {!needsChoice && <span>{formatRM(i.priceSen)}</span>}
            </li>
          ))}
        </ul>
      </Card>

      {needsChoice && (
        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold">Pilih satu pilihan</legend>
          {view.options.map((o) => (
            <label
              key={o.id}
              className={`block min-h-14 cursor-pointer rounded-xl border p-4 ${optionId === o.id ? "border-byfix-red bg-byfix-raised" : "border-byfix-border bg-byfix-card"}`}
            >
              <input type="radio" name="gred" className="sr-only" checked={optionId === o.id} onChange={() => setOptionId(o.id)} />
              <span className="block text-lg font-semibold">{o.grade ?? o.repairType}</span>
              <span className="block">{formatRM(o.priceSen)}</span>
              <span className="block text-sm text-byfix-muted">Jaminan {o.warrantyMonths} bulan</span>
            </label>
          ))}
        </fieldset>
      )}

      <Card>
        {baseKnown ? (
          <p className="text-lg">
            Harga asal {formatRM(view.baseSen ?? 0)} → Harga baru <strong>{needsChoice && !chosen ? "—" : formatRM((view.baseSen ?? 0) + extra)}</strong>
          </p>
        ) : (
          <p className="text-lg">Harga tambahan <strong>{needsChoice && !chosen ? "—" : formatRM(extra)}</strong></p>
        )}
      </Card>

      {!knownPhone && (
        <label className="block text-sm text-byfix-muted">
          Nombor anda
          <input
            inputMode="tel"
            autoComplete="tel"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="012-345 6789"
            className="mt-1 block min-h-12 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
          />
        </label>
      )}

      {wantsCall && <p role="status" className="rounded-lg border border-byfix-border bg-byfix-card p-3">Technician akan menghubungi anda tidak lama lagi.</p>}
      {error && <p role="alert" className="text-byfix-red">{error}</p>}

      <button type="button" disabled={busy || decided || (needsChoice && !chosen)} onClick={() => act("SETUJU")} className={`${btn} bg-byfix-red text-byfix-white`}>
        SETUJU {needsChoice && !chosen ? "" : formatRM(extra)}
      </button>
      <button type="button" disabled={busy} onClick={() => act("TOLAK")} className={`${btn} border border-byfix-border text-byfix-white`}>
        TOLAK — teruskan kerja asal sahaja
      </button>
      <button type="button" disabled={busy || wantsCall} onClick={() => act("NAK_BERCAKAP")} className={`${btn} border border-byfix-border text-byfix-white`}>
        Nak bercakap dengan technician
      </button>
    </div>
  );
}
