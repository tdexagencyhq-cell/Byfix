"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { resetPasswordAction } from "./actions";

/** Owner resets a staff password; the temporary password is shown once, here only. */
export function ResetPassword({ staffId, name }: { staffId: string; name: string }) {
  const [temp, setTemp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!window.confirm(`Set semula kata laluan ${name}? Semua sesi ${name} akan dilog keluar.`)) return;
    setBusy(true);
    setError(null);
    const r = await resetPasswordAction(staffId);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setTemp(r.temp);
  }
  if (temp) {
    return (
      <p role="status" className="text-sm">
        Kata laluan sementara (dipapar sekali sahaja): <code data-testid="temp-password" className="font-mono text-byfix-white">{temp}</code>
      </p>
    );
  }
  return (
    <>
      <Button type="button" variant="secondary" disabled={busy} onClick={go}>Set semula kata laluan</Button>
      {error && <span role="alert" className="ml-2 text-sm text-byfix-red">{error}</span>}
    </>
  );
}
