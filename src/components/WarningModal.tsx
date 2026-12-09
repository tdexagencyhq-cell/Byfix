"use client";
import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import type { Warning } from "@/domain/warnings";

function AlertIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 shrink-0 text-byfix-red" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 2 21h20L12 3Z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

/**
 * Hard-guard dialog. Only roles with `guard.override` get the reason box and "Override & teruskan";
 * everyone else just sees the message and "Batal". `onOverride` resolves to an error message or null on success.
 */
export function WarningModal({
  open,
  message,
  canOverride,
  onOverride,
  onCancel,
}: {
  open: boolean;
  message: string;
  canOverride: boolean;
  onOverride: (reason: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    setError(null);
    const e = await onOverride(reason);
    setBusy(false);
    if (e) setError(e);
    else setReason("");
  }

  return (
    <Modal open={open} onClose={onCancel} title="Amaran">
      <div className="flex items-start gap-3">
        <AlertIcon />
        <p className="text-base">{message}</p>
      </div>
      {canOverride && (
        <label className="mt-4 block text-sm text-byfix-muted">
          Sebab override
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            className="mt-1 block w-full rounded-lg border border-byfix-border bg-byfix-raised p-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
          />
        </label>
      )}
      {error && <p role="alert" className="mt-2 text-byfix-red">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Batal</Button>
        {canOverride && <Button disabled={busy || !reason.trim()} onClick={go}>Override &amp; teruskan</Button>}
      </div>
    </Modal>
  );
}

/** Acknowledge-only warnings: "Faham" per item, never blocks saving. */
export function WarningList({
  warnings,
  acked,
  onAck,
}: {
  warnings: Warning[];
  acked: string[];
  onAck: (code: Warning["code"]) => void;
}) {
  if (warnings.length === 0) return null;
  return (
    <ul aria-label="Amaran" className="space-y-2">
      {warnings.map((w) => {
        const done = acked.includes(w.code);
        return (
          <li key={w.code} className="flex items-center gap-3 rounded-lg border border-byfix-warning bg-byfix-raised p-3">
            <AlertIcon />
            <span className="flex-1">{w.message}</span>
            {done ? <span className="text-sm text-byfix-success">Difahami</span> : <Button variant="secondary" onClick={() => onAck(w.code)}>Faham</Button>}
          </li>
        );
      })}
    </ul>
  );
}
