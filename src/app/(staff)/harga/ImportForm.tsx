"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { parseCsv } from "@/domain/price";
import { importPriceAction } from "./actions";

const FIELDS = [
  { key: "brand", label: "Jenama", required: true, guess: /jenama|brand/i },
  { key: "model", label: "Model", required: true, guess: /model/i },
  { key: "repairType", label: "Repair", required: true, guess: /repair|servis|service/i },
  { key: "price", label: "Harga", required: true, guess: /harga|price/i },
  { key: "grade", label: "Gred (pilihan)", required: false, guess: /gred|grade/i },
  { key: "cost", label: "Kos (pilihan)", required: false, guess: /kos|cost/i },
  { key: "warrantyMonths", label: "Jaminan (pilihan)", required: false, guess: /jaminan|warranty/i },
] as const;
type Key = (typeof FIELDS)[number]["key"];

export function ImportForm() {
  const [csv, setCsv] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Partial<Record<Key, string>>>({});
  const [result, setResult] = useState<Awaited<ReturnType<typeof importPriceAction>> | null>(null);
  const [pending, start] = useTransition();

  const header = rows[0] ?? [];
  const ready = FIELDS.every((f) => !f.required || map[f.key]);

  async function onFile(file: File | undefined) {
    setResult(null);
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsv(text);
    setCsv(text);
    setRows(parsed);
    const guess: Partial<Record<Key, string>> = {};
    for (const f of FIELDS) guess[f.key] = parsed[0]?.map((h) => h.trim()).find((h) => f.guess.test(h));
    setMap(guess);
  }

  function run() {
    start(async () => {
      setResult(await importPriceAction(csv, map as never));
    });
  }

  const idx = (k: Key) => (map[k] ? header.findIndex((h) => h.trim() === map[k]) : -1);

  return (
    <div className="space-y-4">
      <label className="block text-sm text-byfix-muted">
        Fail CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised p-2 text-byfix-white"
        />
      </label>
      {header.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FIELDS.map((f) => (
              <label key={f.key} className="block text-sm text-byfix-muted">
                {`Lajur ${f.label}`}
                <select
                  value={map[f.key] ?? ""}
                  onChange={(e) => setMap({ ...map, [f.key]: e.target.value || undefined })}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-byfix-white"
                >
                  <option value="">{f.required ? "Pilih lajur" : "Tiada"}</option>
                  {header.map((h) => (
                    <option key={h} value={h.trim()}>{h.trim()}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div>
            <h3 className="text-sm text-byfix-muted">Pratonton (10 baris pertama)</h3>
            <table aria-label="Pratonton" className="mt-2 w-full text-left text-sm">
              <thead className="text-byfix-muted">
                <tr>{FIELDS.map((f) => <th key={f.key} className="py-1">{f.label.replace(" (pilihan)", "")}</th>)}</tr>
              </thead>
              <tbody>
                {rows.slice(1, 11).map((r, n) => (
                  <tr key={n} className="border-t border-byfix-border">
                    {FIELDS.map((f) => <td key={f.key} className="py-1">{idx(f.key) >= 0 ? r[idx(f.key)] : ""}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button onClick={run} disabled={!ready || pending}>{pending ? "Mengimport..." : "Import"}</Button>
        </>
      )}
      {result && (
        <div role="status" className="space-y-2">
          {result.fatal && <p role="alert" className="text-byfix-red">{result.fatal}</p>}
          <p>{`${result.created} baru, ${result.updated} dikemas kini, ${result.errors.length} ralat`}</p>
          {result.errors.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-byfix-red">
              {result.errors.map((e, i) => <li key={i}>{`Baris ${e.row}: ${e.message}`}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
