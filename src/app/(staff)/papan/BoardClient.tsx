"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Drawer } from "@/components/ui/Drawer";
import { BOARD_COLUMNS } from "@/domain/board";
import { STATUS_LABEL } from "@/domain/status";
import type { BoardCard } from "@/server/board";
import { TicketDrawer } from "./TicketDrawer";

type Filter = "SEMUA" | "SAYA" | "LEWAT" | "BERCAKAP";
const FILTERS: [Filter, string][] = [
  ["SEMUA", "Semua"],
  ["SAYA", "Tiket saya"],
  ["LEWAT", "Lewat"],
  ["BERCAKAP", "Nak bercakap"],
];

const dateFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });

export function BoardClient({ cards, staffId }: { cards: BoardCard[]; staffId: string }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("SEMUA");
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = cards.filter((c) => {
    if (filter === "SAYA") return c.techId === staffId;
    if (filter === "LEWAT") return c.flags.late;
    if (filter === "BERCAKAP") return c.flags.wantsCall;
    return true;
  });
  const wantCallCount = cards.filter((c) => c.flags.wantsCall).length;

  return (
    <>
      {wantCallCount > 0 && (
        <p role="status" className="mb-3 rounded-lg border border-byfix-red bg-byfix-red/20 px-4 py-2">
          {wantCallCount} pelanggan nak bercakap dengan technician
        </p>
      )}
      <div role="group" aria-label="Tapis tiket" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={`min-h-11 rounded-full border px-4 ${filter === key ? "border-byfix-red bg-byfix-red text-byfix-white" : "border-byfix-border text-byfix-muted hover:text-byfix-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
      <div className="grid grid-cols-7 gap-3" style={{ minWidth: 1100 }}>
        {BOARD_COLUMNS.map((status) => {
          const col = shown.filter((c) => c.status === status);
          return (
            <section key={status} aria-label={STATUS_LABEL[status]} className="rounded-xl border border-byfix-border bg-byfix-card p-3">
              <h2 className="mb-3 text-sm font-semibold text-byfix-muted">
                {STATUS_LABEL[status]} <span className="ml-1">({col.length})</span>
              </h2>
              <ul className="space-y-2">
                {col.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(c.id)}
                      aria-label={`Buka tiket ${c.number}`}
                      className={`block min-h-11 w-full rounded-lg border bg-byfix-raised p-3 text-left hover:border-byfix-white ${c.flags.late || c.flags.wantsCall ? "border-byfix-red" : "border-byfix-border"}`}
                    >
                      <span className="block font-semibold">{c.number}</span>
                      <span className="block text-sm">{c.device}</span>
                      <span className="block text-sm text-byfix-muted">{c.techName ?? "Tiada technician"}</span>
                      <span className="block text-xs text-byfix-muted">ETA {dateFmt.format(new Date(c.etaDone))}</span>
                      {c.partsEta && <span className="block text-xs text-byfix-muted">Part {dateFmt.format(new Date(c.partsEta))}</span>}
                      <span className="mt-1 flex flex-wrap gap-1">
                        {c.flags.etaLate && <Badge tone="red">ETA lewat</Badge>}
                        {c.flags.partsLate && <Badge tone="red">Part lewat</Badge>}
                        {c.flags.quoteStale && <Badge tone="red">Tiada jawapan 24j</Badge>}
                        {c.flags.wantsCall && <Badge tone="red">Nak bercakap</Badge>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      </div>
      <Drawer open={openId !== null} onClose={() => setOpenId(null)} title="Butiran tiket">
        {openId && <TicketDrawer key={openId} ticketId={openId} onChanged={() => router.refresh()} />}
      </Drawer>
    </>
  );
}
