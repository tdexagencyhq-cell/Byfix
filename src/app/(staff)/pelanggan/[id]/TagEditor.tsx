"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PRESET_TAGS } from "@/domain/search";
import { addTagAction, removeTagAction } from "../actions";

export function TagEditor({ customerId, initial, editable }: { customerId: string; initial: string[]; editable: boolean }) {
  const [tags, setTags] = useState(initial);
  const [free, setFree] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => ReturnType<typeof addTagAction>) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) {
      setTags(r.tags);
      return true;
    }
    setError(r.error);
    return false;
  }

  return (
    <div className="space-y-3">
      <ul aria-label="Tag pelanggan" className="flex flex-wrap gap-2">
        {tags.length === 0 && <li className="text-byfix-muted">Tiada tag</li>}
        {tags.map((t) => (
          <li key={t}>
            <Badge tone="red">
              {t}
              {editable && (
                <button type="button" aria-label={`Buang tag ${t}`} disabled={busy} className="ml-2 min-h-6 min-w-6" onClick={() => run(() => removeTagAction(customerId, t))}>×</button>
              )}
            </Badge>
          </li>
        ))}
      </ul>
      {editable && (
        <>
          <div className="flex flex-wrap gap-2">
            {PRESET_TAGS.filter((p) => !tags.some((t) => t.toLowerCase() === p.toLowerCase())).map((p) => (
              <Button key={p} variant="secondary" disabled={busy} onClick={() => run(() => addTagAction(customerId, p))}>+ {p}</Button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => addTagAction(customerId, free))) setFree("");
            }}
          >
            <label className="text-sm text-byfix-muted">Tag lain
              <input value={free} maxLength={30} onChange={(e) => setFree(e.target.value)} className="mt-1 block min-h-11 rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none" />
            </label>
            <Button type="submit" variant="secondary" disabled={busy || !free.trim()}>Tambah tag</Button>
          </form>
          {error && <p role="alert" className="text-byfix-red">{error}</p>}
        </>
      )}
    </div>
  );
}
