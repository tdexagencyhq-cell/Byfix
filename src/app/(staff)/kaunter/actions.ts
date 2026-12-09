"use server";
import { requireStaff } from "@/server/session";
import { confirmCheckin } from "@/server/checkin";
import { parsePriceSen } from "@/domain/price";
import { overrideGuard } from "@/server/overrides";
import { lookupDraftWarnings } from "@/server/warnings";
import { UserError } from "@/server/errors";
import type { Warning } from "@/domain/warnings";

export interface ConfirmFormInput {
  priceItemId: string | null;
  warrantyMonths: number;
  assignedTechId: string;
  /** datetime-local value, Asia/Kuala_Lumpur */
  etaLocal: string;
  depositRm: string;
  depositMethod: string;
  imei: string;
  checklist: Record<string, string>;
  beforePhotoKeys: string[];
  linkInPerson: boolean;
  overrideId?: string;
  warningCodes?: string[];
  updateProfile?: boolean;
}

export async function confirmCheckinAction(
  draftId: string,
  input: ConfirmFormInput,
): Promise<{ ok: true; ticketId: string; number: string } | { ok: false; error: string }> {
  const staff = await requireStaff("checkin.confirm");
  try {
    const eta = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.etaLocal) ? new Date(`${input.etaLocal}:00+08:00`) : null;
    if (!eta || Number.isNaN(eta.getTime())) return { ok: false, error: "Sila isi anggaran siap" };
    const depositSen = input.depositRm.trim() === "" ? 0 : parsePriceSen(input.depositRm);
    if (depositSen == null) return { ok: false, error: "Deposit tidak sah" };
    const r = await confirmCheckin(
      draftId,
      {
        priceItemId: input.priceItemId || undefined,
        warrantyMonths: input.warrantyMonths,
        assignedTechId: input.assignedTechId || undefined,
        etaDone: eta,
        depositSen,
        depositMethod: input.depositMethod || undefined,
        imei: input.imei || undefined,
        checklist: input.checklist,
        beforePhotoKeys: input.beforePhotoKeys,
        linkInPerson: input.linkInPerson,
        overrideId: input.overrideId || undefined,
        warningCodes: input.warningCodes,
        updateProfile: input.updateProfile === true,
      },
      staff.id,
    );
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Gagal menyimpan tiket" };
  }
}

/** Manager/owner override of the BEFORE photo guard; role is re-checked server-side. */
export async function overrideBeforePhotosAction(reason: string): Promise<{ ok: true; overrideId: string } | { ok: false; error: string }> {
  const staff = await requireStaff("checkin.confirm");
  try {
    const o = await overrideGuard({ staffId: staff.id, guard: "BEFORE_PHOTOS", reason: String(reason) });
    return { ok: true, overrideId: o.id };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("override failed", e);
    return { ok: false, error: "Ralat, sila cuba lagi" };
  }
}

/** Recomputes warnings once the counter staff scans/types the IMEI (validated, rate-limited, audited). */
export async function draftWarningsAction(draftId: string, imei: string): Promise<Warning[]> {
  const staff = await requireStaff("checkin.confirm");
  try {
    return await lookupDraftWarnings(staff.id, String(draftId), String(imei));
  } catch (e) {
    if (!(e instanceof UserError)) console.error("imei lookup failed", e);
    return [];
  }
}
