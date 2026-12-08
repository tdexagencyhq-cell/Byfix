"use client";
import { useEffect, useRef, useState } from "react";
import { resizeImage } from "@/lib/resize-image";

export type Phase = "BEFORE" | "AFTER" | "QUOTE";
export type Uploader = (blob: Blob, phase: Phase) => Promise<string>;

type Item = { id: number; status: "uploading" | "done" | "failed" | "unsupported"; blob?: Blob; key?: string };

export const defaultUploader: Uploader = async (blob, phase) => {
  const fd = new FormData();
  fd.append("file", blob, "foto.jpg");
  fd.append("phase", phase);
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) throw new Error("upload failed");
  return ((await res.json()) as { key: string }).key;
};

export function PhotoCapture({
  phase,
  required = 3,
  onChange,
  uploader = defaultUploader,
}: {
  phase: Phase;
  required?: number;
  onChange: (keys: string[]) => void;
  uploader?: Uploader;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const keys = items.filter((i) => i.status === "done").map((i) => i.key as string);
  const keysSig = keys.join("|");
  useEffect(() => {
    onChangeRef.current(keysSig ? keysSig.split("|") : []);
  }, [keysSig]);

  function patch(id: number, p: Partial<Item>) {
    setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...p } : i)));
  }

  async function upload(id: number, blob: Blob) {
    patch(id, { status: "uploading", blob });
    try {
      const key = await uploader(blob, phase);
      patch(id, { status: "done", key });
    } catch {
      patch(id, { status: "failed" });
    }
  }

  async function onPick(files: FileList | null) {
    const file = files?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    const id = nextId.current++;
    setItems((cur) => [...cur, { id, status: "uploading" }]);
    let blob: Blob;
    try {
      blob = await resizeImage(file);
    } catch {
      patch(id, { status: "unsupported" });
      return;
    }
    await upload(id, blob);
  }

  // Disable once enough photos are done (or in flight), so the counter cannot over-capture.
  const full = items.filter((i) => i.status === "uploading" || i.status === "done").length >= required;
  const remove = (id: number) => setItems((cur) => cur.filter((i) => i.id !== id));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <span className="text-lg font-medium" aria-live="polite">
          {keys.length}/{required} gambar
        </span>
        <button
          type="button"
          disabled={full}
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-11 items-center rounded-lg bg-byfix-red px-5 font-medium text-byfix-white disabled:opacity-50"
        >
          Ambil gambar
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Pilih gambar"
          data-testid="photo-input"
          onChange={(e) => onPick(e.target.files)}
        />
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {items.map((i, n) => (
          <li key={i.id} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-byfix-border bg-byfix-raised px-3 py-2">
            <span className="text-sm text-byfix-muted">Gambar {n + 1}</span>
            {i.status === "uploading" && <span className="text-sm text-byfix-warning">Memuat naik…</span>}
            {i.status === "done" && <span className="text-sm text-byfix-success" aria-label="Berjaya">✓</span>}
            {i.status === "unsupported" && (
              <span className="flex items-center gap-2">
                <span role="alert" className="text-sm text-byfix-red">Format gambar tidak disokong, sila ambil semula</span>
                <button type="button" onClick={() => remove(i.id)} className="min-h-11 rounded-lg border border-byfix-border px-3 text-sm text-byfix-white">
                  Buang
                </button>
              </span>
            )}
            {i.status === "failed" && (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!i.blob}
                  onClick={() => i.blob && upload(i.id, i.blob)}
                  className="min-h-11 rounded-lg border border-byfix-red px-3 text-sm text-byfix-white"
                >
                  Gagal — Cuba lagi
                </button>
                <button type="button" onClick={() => remove(i.id)} className="min-h-11 rounded-lg border border-byfix-border px-3 text-sm text-byfix-white">
                  Buang
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
