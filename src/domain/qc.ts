/** Post-repair test checklist (spec 7.10), ticked by the technician in QC before Siap diambil. Pure. */

export const QC_CHECKLIST_ITEMS = [
  "Skrin/sentuhan",
  "Kamera",
  "Mic",
  "Speaker",
  "Cas",
  "WiFi/Bluetooth",
  "Butang",
  "Face ID/Cap jari",
] as const;

/** Items that may be "TIADA" (not applicable): not every device has biometrics. */
export const QC_OPTIONAL_ITEMS: readonly string[] = ["Face ID/Cap jari"];

export const QC_VALUES = ["OK", "ROSAK", "TAK_DAPAT_DIUJI", "TIADA"] as const;
export type QcValue = (typeof QC_VALUES)[number];

export const QC_VALUE_LABEL: Record<QcValue, string> = {
  OK: "OK",
  ROSAK: "Rosak",
  TAK_DAPAT_DIUJI: "Tak dapat diuji",
  TIADA: "Tiada pada peranti",
};

export const QC_INCOMPLETE = "Lengkapkan semakan selepas repair";

/** Returns the error message, or null when every item has an allowed value. */
export function validateQcItems(items: Record<string, unknown>): string | null {
  for (const k of Object.keys(items)) if (!(QC_CHECKLIST_ITEMS as readonly string[]).includes(k)) return "Item semakan tidak sah";
  for (const k of QC_CHECKLIST_ITEMS) {
    const v = items[k];
    if (typeof v !== "string" || !(QC_VALUES as readonly string[]).includes(v)) return `${QC_INCOMPLETE}: ${k}`;
    if (v === "TIADA" && !QC_OPTIONAL_ITEMS.includes(k)) return `Pilihan tidak sah untuk ${k}`;
  }
  return null;
}

/** True when a stored ticket.qcChecklist is complete. */
export function qcComplete(stored: unknown): boolean {
  if (!stored || typeof stored !== "object") return false;
  const items = (stored as { items?: unknown }).items;
  if (!items || typeof items !== "object") return false;
  return validateQcItems(items as Record<string, unknown>) === null;
}
