"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { releaseConversationAction, replyAction, sendTemplateAction, takeConversationAction } from "../actions";

export interface TemplateOption { ticketId: string; label: string }

export function ReplyForm(props: {
  id: string;
  mine: boolean;
  assigneeName: string | null;
  canForce: boolean;
  windowOpen: boolean;
  templates: TemplateOption[];
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    after?.();
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!props.mine && !props.assigneeName && <Button disabled={busy} onClick={() => go(() => takeConversationAction(props.id))}>Ambil perbualan</Button>}
        {!props.mine && props.assigneeName && props.canForce && (
          <Button variant="secondary" disabled={busy} onClick={() => go(() => takeConversationAction(props.id, true))}>Ambil alih daripada {props.assigneeName}</Button>
        )}
        {props.mine && <Button variant="secondary" disabled={busy} onClick={() => go(() => releaseConversationAction(props.id))}>Lepaskan</Button>}
        {props.assigneeName && !props.mine && <span className="text-sm text-byfix-warning">Sedang dijawab oleh {props.assigneeName}</span>}
      </div>
      {props.windowOpen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void go(() => replyAction(props.id, body), () => setBody(""));
          }}
          className="flex gap-2"
        >
          <label htmlFor="balas" className="sr-only">Balasan</label>
          <textarea id="balas" value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={4096} className="min-h-11 flex-1 rounded-lg border border-byfix-border bg-byfix-raised p-3 text-byfix-white" />
          <Button type="submit" disabled={busy || !body.trim()}>Hantar</Button>
        </form>
      ) : (
        <div className="rounded-lg border border-byfix-border p-3">
          <p className="text-byfix-warning">Lebih 24 jam — hanya mesej templat dibenarkan</p>
          {props.templates.length === 0 ? (
            <p className="mt-1 text-sm text-byfix-muted">Tiada tiket aktif untuk dihantar sebagai templat.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {props.templates.map((t) => (
                <Button key={t.ticketId} variant="secondary" disabled={busy} onClick={() => go(() => sendTemplateAction(props.id, t.ticketId))}>{t.label}</Button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-byfix-red">{error}</p>}
    </div>
  );
}
