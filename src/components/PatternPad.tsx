"use client";
import { useRef, useState } from "react";
import type { DeviceSecret } from "@/domain/password-vault";

const SIZE = 240;
const CELL = SIZE / 3;
const HIT = 36;
const MIN_POINTS = 4;
const center = (i: number) => ({ x: (i % 3) * CELL + CELL / 2, y: Math.floor(i / 3) * CELL + CELL / 2 });

type Tab = "PATTERN" | "PIN" | "TEXT";
const TABS: { id: Tab; label: string }[] = [
  { id: "PATTERN", label: "Corak" },
  { id: "PIN", label: "PIN" },
  { id: "TEXT", label: "Teks" },
];

export function PatternPad({ onChange }: { onChange: (secret: DeviceSecret | null) => void }) {
  const [tab, setTab] = useState<Tab>("PATTERN");
  const [points, setPoints] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState(false);
  const [pin, setPin] = useState("");
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<number[]>([]);

  function pos(e: React.PointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE };
  }
  function hit(p: { x: number; y: number }) {
    const last = live.current.length ? center(live.current[live.current.length - 1]) : p;
    const crossed = Array.from({ length: 9 }, (_, i) => i)
      .filter((i) => !live.current.includes(i) && Math.hypot(center(i).x - p.x, center(i).y - p.y) <= HIT)
      .sort((a, b) => Math.hypot(center(a).x - last.x, center(a).y - last.y) - Math.hypot(center(b).x - last.x, center(b).y - last.y));
    if (crossed.length) {
      live.current = [...live.current, ...crossed];
      setPoints(live.current);
    }
  }
  function down(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    live.current = [];
    setPoints([]);
    setError(false);
    onChange(null);
    setDrawing(true);
    const p = pos(e);
    setCursor(p);
    hit(p);
  }
  function move(e: React.PointerEvent) {
    if (!drawing) return;
    const p = pos(e);
    setCursor(p);
    hit(p);
  }
  function up() {
    if (!drawing) return;
    setDrawing(false);
    setCursor(null);
    const pts = live.current;
    if (pts.length === 0) return;
    if (pts.length < MIN_POINTS) {
      setError(true);
      onChange(null);
    } else {
      onChange({ kind: "PATTERN", points: pts });
    }
  }
  function reset() {
    live.current = [];
    setPoints([]);
    setError(false);
    onChange(null);
  }
  function switchTab(t: Tab) {
    setTab(t);
    if (t === "PATTERN") onChange(points.length >= MIN_POINTS ? { kind: "PATTERN", points } : null);
    else if (t === "PIN") onChange(pin ? { kind: "PIN", value: pin } : null);
    else onChange(text ? { kind: "TEXT", value: text } : null);
  }

  const line = points.map((p) => center(p));
  return (
    <div className="space-y-4">
      <div role="tablist" className="inline-flex rounded-lg border border-byfix-border bg-byfix-card p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => switchTab(t.id)}
            className={`min-h-11 min-w-20 rounded-md px-4 font-medium ${
              tab === t.id ? "bg-byfix-red text-byfix-white" : "text-byfix-muted hover:text-byfix-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "PATTERN" && (
        <div className="space-y-3">
          <div
            ref={ref}
            data-testid="pattern-grid"
            className="relative touch-none select-none rounded-xl border border-byfix-border bg-byfix-raised"
            style={{ width: SIZE, height: SIZE }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <svg width={SIZE} height={SIZE} className="pointer-events-none absolute inset-0">
              <polyline
                points={[...line, ...(drawing && cursor && line.length ? [cursor] : [])].map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke="var(--byfix-red)"
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {Array.from({ length: 9 }, (_, i) => {
                const c = center(i);
                const on = points.includes(i);
                return (
                  <g key={i}>
                    <circle cx={c.x} cy={c.y} r={on ? 14 : 9} fill={on ? "var(--byfix-red)" : "var(--byfix-muted)"} />
                    {on && <text x={c.x} y={c.y + 4} textAnchor="middle" fontSize="12" fill="#fff">{points.indexOf(i) + 1}</text>}
                  </g>
                );
              })}
            </svg>
          </div>
          {error && <p role="alert" className="text-sm text-byfix-red">Corak mesti sekurang-kurangnya 4 titik</p>}
          <button type="button" onClick={reset} className="min-h-11 rounded-lg border border-byfix-border px-4 text-byfix-white hover:bg-byfix-raised">
            Padam corak
          </button>
        </div>
      )}

      {tab === "PIN" && (
        <label className="block text-sm text-byfix-muted">
          PIN peranti
          <input
            inputMode="numeric"
            value={pin}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "");
              setPin(v);
              onChange(v ? { kind: "PIN", value: v } : null);
            }}
            className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
          />
        </label>
      )}

      {tab === "TEXT" && (
        <label className="block text-sm text-byfix-muted">
          Kata laluan teks
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              onChange(e.target.value ? { kind: "TEXT", value: e.target.value } : null);
            }}
            className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
          />
        </label>
      )}
    </div>
  );
}
