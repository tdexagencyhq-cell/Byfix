"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Polls by re-running the server components every `ms` (default 10s) while the tab is visible. */
export function AutoRefresh({ ms = 10_000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [router, ms]);
  return null;
}
