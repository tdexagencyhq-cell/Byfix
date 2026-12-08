"use client";
import { useEffect, useState } from "react";

/** Unread alert for the nav; polls every 10s. */
export function NavBadge({ initial }: { initial: number }) {
  const [n, setN] = useState(initial);
  useEffect(() => {
    let live = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/inbox/unread", { cache: "no-store" });
        if (r.ok && live) setN(((await r.json()) as { unread: number }).unread);
      } catch {
        /* offline: keep last value */
      }
    };
    const t = setInterval(tick, 10_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  if (n <= 0) return null;
  return (
    <span aria-label={`${n} mesej belum dibaca`} className="ml-2 inline-flex min-w-6 items-center justify-center rounded-full bg-byfix-red px-2 text-sm font-semibold text-byfix-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}
