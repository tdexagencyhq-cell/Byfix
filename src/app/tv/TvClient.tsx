"use client";
import { useCallback, useEffect, useRef, useState } from "react";

interface State {
  serving: string | null;
  next: string[];
  readyForPickup: string[];
  avgWaitMin: number;
}

const clockFmt = new Intl.DateTimeFormat("ms-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

function beep(ctx: AudioContext) {
  // Two short rising tones generated in code (no audio file).
  [660, 880].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime + i * 0.22;
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.22);
  });
}

export function TvClient({ token, initial }: { token: string; initial: State }) {
  const [state, setState] = useState<State>(initial);
  const [now, setNow] = useState("");
  const [armed, setArmed] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const lastServing = useRef(initial.serving);

  const arm = useCallback(() => {
    if (ctxRef.current) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) ctxRef.current = new AC();
    void ctxRef.current?.resume();
    setArmed(true);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(clockFmt.format(new Date())), 1000);
    setNow(clockFmt.format(new Date()));
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/tv/state?k=${encodeURIComponent(token)}`, { cache: "no-store" });
        if (!r.ok || stop) return;
        const s = (await r.json()) as State;
        if (s.serving && s.serving !== lastServing.current && ctxRef.current) beep(ctxRef.current);
        lastServing.current = s.serving;
        setState(s);
      } catch {
        /* keep showing the last state */
      }
    };
    const t = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [token]);

  return (
    <main className="flex min-h-screen flex-col gap-8 bg-byfix-black p-10 text-byfix-white">
      {!armed && (
        <button
          type="button"
          onClick={arm}
          onKeyDown={arm}
          autoFocus
          className="fixed inset-0 z-10 flex items-center justify-center bg-black/90 text-4xl font-semibold"
        >
          Ketik untuk aktifkan bunyi
        </button>
      )}
      <header className="flex items-center justify-between">
        <span className="text-4xl font-bold tracking-wide text-byfix-red">BYFIX</span>
        <span className="text-5xl tabular-nums" data-testid="tv-clock">{now}</span>
      </header>
      <section className="rounded-3xl border border-byfix-border bg-byfix-card p-10 text-center">
        <p className="text-4xl text-byfix-muted">Sedang dilayan</p>
        <p data-testid="tv-serving" className="text-[14rem] font-extrabold leading-none text-byfix-red">{state.serving ?? "—"}</p>
      </section>
      <div className="grid flex-1 grid-cols-2 gap-8">
        <section className="rounded-3xl border border-byfix-border bg-byfix-card p-8">
          <h2 className="mb-4 text-4xl font-semibold">Seterusnya</h2>
          <ul data-testid="tv-next" className="space-y-2 text-6xl font-bold tabular-nums">
            {state.next.length ? state.next.map((n) => <li key={n}>{n}</li>) : <li className="text-byfix-muted">—</li>}
          </ul>
          <p className="mt-6 text-3xl text-byfix-muted">Purata menunggu: {state.avgWaitMin} min</p>
        </section>
        <section className="rounded-3xl border border-byfix-border bg-byfix-card p-8">
          <h2 className="mb-4 text-4xl font-semibold">Siap untuk diambil</h2>
          <ul data-testid="tv-ready" className="grid grid-cols-2 gap-x-6 gap-y-2 text-4xl font-semibold tabular-nums">
            {state.readyForPickup.length ? state.readyForPickup.map((n) => <li key={n}>{n}</li>) : <li className="text-byfix-muted">—</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}
