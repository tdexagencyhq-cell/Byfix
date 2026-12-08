/** Price-list helpers: money parsing, CSV parsing, margin, warranty defaults. Pure, client-safe. */
import type { Role } from "@/domain/permissions";

/** Parses "250", "250.00", "RM250", "RM 1,250.00" into sen. Null if invalid (negative, >2 decimals, junk). */
export function parsePriceSen(raw: string): number | null {
  const s = raw.trim().replace(/^RM\s*/i, "");
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Minimal RFC-4180 style CSV parser: quoted fields, "" escapes, BOM, CRLF. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      endRow();
    } else field += c;
  }
  if (field !== "" || row.length) endRow();
  return rows;
}

/** Margin in sen, or null when no cost is recorded. */
export function marginSen(item: { priceSen: number; costSen: number | null }): number | null {
  return item.costSen == null ? null : item.priceSen - item.costSen;
}

/** Part cost and margin are visible to OWNER and MANAGER only. */
export function canSeeCost(roles: Role[]): boolean {
  return roles.includes("OWNER") || roles.includes("MANAGER");
}

/** Default warranty (months) when the CSV has no warranty column. */
export function defaultWarranty(grade: string | null): number {
  return grade === "INCELL" ? 1 : 3;
}
