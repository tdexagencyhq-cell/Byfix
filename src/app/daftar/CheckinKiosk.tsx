"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckinForm } from "./CheckinForm";

export const IDLE_RESET_MS = 2 * 60_000;
export const DONE_RESET_MS = 10_000;

/**
 * Shared-tablet privacy: the form is remounted (all fields cleared) 10 s after a submission
 * and after 2 minutes without any interaction.
 */
export function CheckinKiosk({ brands }: { brands: string[] }) {
  const [epoch, setEpoch] = useState(0);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reset = useCallback(() => setEpoch((e) => e + 1), []);

  useEffect(() => {
    const arm = () => {
      if (idle.current) clearTimeout(idle.current);
      idle.current = setTimeout(reset, IDLE_RESET_MS);
    };
    const events = ["pointerdown", "keydown", "input", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      events.forEach((e) => window.removeEventListener(e, arm));
      if (idle.current) clearTimeout(idle.current);
    };
  }, [epoch, reset]);

  return <CheckinForm key={epoch} brands={brands} onDone={() => setTimeout(reset, DONE_RESET_MS)} />;
}
