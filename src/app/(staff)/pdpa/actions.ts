"use server";
import { revalidatePath } from "next/cache";
import { DataRequestKind } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { UserError } from "@/server/errors";
import { normalizePhone } from "@/domain/phone";
import { completeDataRequest, createDataRequest, createIncident, updateIncident } from "@/server/pdpa";

function fail(e: unknown): never {
  if (e instanceof UserError) throw e;
  throw new Error("Ralat, sila cuba lagi");
}

/** `datetime-local` values are Kuala Lumpur wall time. */
function parseKl(v: FormDataEntryValue | null): Date | null {
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(s)) return null;
  const d = new Date(`${s.length === 16 ? `${s}:00` : s}+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createIncidentAction(form: FormData): Promise<void> {
  const staff = await requireStaff("pdpa.manage");
  const discoveredAt = parseKl(form.get("discoveredAt"));
  if (!discoveredAt) throw new UserError("Tarikh ditemui tidak sah");
  try {
    await createIncident(staff.id, {
      discoveredAt,
      description: String(form.get("description") ?? ""),
      affectedCount: Number(form.get("affectedCount")),
      significantHarm: form.get("significantHarm") === "on",
    });
  } catch (e) { fail(e); }
  revalidatePath("/pdpa");
}

export async function updateIncidentAction(form: FormData): Promise<void> {
  const staff = await requireStaff("pdpa.manage");
  const id = String(form.get("id") ?? "");
  const patch: Parameters<typeof updateIncident>[2] = { significantHarm: form.get("significantHarm") === "on" };
  const at = parseKl(form.get("notifiedAt")) ?? new Date();
  if (form.get("markCommissioner") === "1") patch.commissionerNotifiedAt = at;
  if (form.get("markSubjects") === "1") patch.subjectsNotifiedAt = at;
  try { await updateIncident(staff.id, id, patch); } catch (e) { fail(e); }
  revalidatePath("/pdpa");
}

export async function createDataRequestAction(form: FormData): Promise<void> {
  const staff = await requireStaff("pdpa.manage");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const kind = String(form.get("kind") ?? "");
  if (!phone) throw new UserError("Nombor telefon tidak sah");
  if (!(kind in DataRequestKind)) throw new UserError("Jenis permintaan tidak sah");
  const customer = await prisma.customer.findUnique({ where: { phone }, select: { id: true } });
  if (!customer) throw new UserError("Pelanggan tidak dijumpai");
  const receivedAt = parseKl(form.get("receivedAt")) ?? new Date();
  try { await createDataRequest(staff.id, { customerId: customer.id, kind: kind as DataRequestKind, receivedAt }); } catch (e) { fail(e); }
  revalidatePath("/pdpa");
}

export async function completeDataRequestAction(form: FormData): Promise<void> {
  const staff = await requireStaff("pdpa.manage");
  try { await completeDataRequest(staff.id, String(form.get("id") ?? ""), new Date()); } catch (e) { fail(e); }
  revalidatePath("/pdpa");
}
