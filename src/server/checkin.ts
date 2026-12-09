import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { getStorage, type Storage } from "./storage";
import { isVerified } from "./otp";
import { createTicket } from "./tickets";
import { isReturningCustomer, profileDiffs, updateCustomerProfile, type ProfileDiff } from "./customers";
import { recordConsent } from "./consent";
import { audit } from "./audit";
import { issueQueueNumber, linkQueueTicket } from "./queue";
import { NOTICE_VERSION } from "@/content/notis-privasi";
import { CheckinError, CHECKLIST_ITEMS, DEPOSIT_METHODS, WARRANTY_OPTIONS, parseDraftForm, type ParsedDraft, type RawDraftForm } from "@/domain/checkin";
import { normalizePhone } from "@/domain/phone";
import { diagnosisFeeSen } from "@/domain/fees";
import { openSecret, sealSecret, type DeviceSecret } from "@/domain/password-vault";

function vaultKey(): Buffer {
  const k = process.env.VAULT_KEY;
  if (!k) throw new Error("VAULT_KEY belum ditetapkan");
  return Buffer.from(k, "base64");
}

interface DraftPayload extends ParsedDraft {
  queueNo: string;
  signatureKey: string;
  secretSealed?: string;
  consentMarketing: boolean;
  noticeVersion: string;
  consentAt: string;
  termsAcceptedAt: string;
  verifiedCustomerId?: string;
}

const PNG_PREFIX = "data:image/png;base64,";
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const MAX_SIGNATURE_BYTES = 512 * 1024;

function decodeSignature(dataUrl: string): Buffer {
  if (!dataUrl.startsWith(PNG_PREFIX)) throw new CheckinError("Tandatangan tidak sah");
  const buf = Buffer.from(dataUrl.slice(PNG_PREFIX.length), "base64");
  if (buf.length < 8 || buf.length > MAX_SIGNATURE_BYTES || !buf.subarray(0, 4).equals(PNG_MAGIC)) throw new CheckinError("Tandatangan tidak sah");
  return buf;
}

export interface SubmitDraftInput {
  form: Omit<RawDraftForm, "hasSignature"> & { hasSignature?: boolean };
  signaturePng: string | null;
  secret: DeviceSecret | null;
  /** OTP session token; when valid for the phone and the customer exists the draft is marked verified. */
  otpToken?: string | null;
}

/** Public check-in: validates, stores signature and sealed secret, creates the draft and its queue number. */
export async function submitDraft(
  input: SubmitDraftInput,
  deps: { storage?: Storage; now?: Date } = {},
): Promise<{ draftId: string; queueNo: string }> {
  const now = deps.now ?? new Date();
  const storage = deps.storage ?? getStorage();
  const phone = normalizePhone(input.form.phone ?? "");
  const existing = phone ? await prisma.customer.findUnique({ where: { phone } }) : null;
  const parsed = parseDraftForm({ ...input.form, hasSignature: !!input.signaturePng }, { customerExists: !!existing });
  if (!parsed.ok) throw new CheckinError(parsed.error);
  const png = decodeSignature(input.signaturePng!);

  let secretSealed: string | undefined;
  if (parsed.value.passwordMode !== "TIDAK_BERI") {
    if (!input.secret) throw new CheckinError("Sila masukkan password atau corak");
    secretSealed = sealSecret(input.secret, vaultKey());
  }

  const kl = new Date(now.getTime() + 8 * 3600_000); // Asia/Kuala_Lumpur (UTC+8, no DST)
  const yyyy = kl.getUTCFullYear();
  const mm = String(kl.getUTCMonth() + 1).padStart(2, "0");
  const signatureKey = `signature/${yyyy}/${mm}/${randomUUID()}.png`;
  await storage.put(signatureKey, png, "image/png");

  const verified = existing && isVerified(parsed.value.phone, input.otpToken, now);
  const payload: Omit<DraftPayload, "queueNo"> & { queueNo: string } = {
    ...parsed.value,
    queueNo: "",
    signatureKey,
    secretSealed,
    consentMarketing: !!input.form.consentMarketing,
    noticeVersion: NOTICE_VERSION,
    consentAt: now.toISOString(),
    termsAcceptedAt: now.toISOString(),
    verifiedCustomerId: verified && existing ? existing.id : undefined,
  };
  // Draft and queue entry are created together so a failure leaves no orphaned queue number.
  const { draft, queueNo } = await prisma.$transaction(async (tx) => {
    const entry = await issueQueueNumber(now, { tx });
    const draft = await tx.checkinDraft.create({
      data: {
        token: randomBytes(24).toString("base64url"),
        payload: { ...payload, queueNo: entry.number } as unknown as Prisma.InputJsonValue,
        createdAt: now,
      },
    });
    await tx.queueEntry.update({ where: { id: entry.id }, data: { draftId: draft.id } });
    return { draft, queueNo: entry.number };
  });
  return { draftId: draft.id, queueNo };
}

export async function listOpenDrafts() {
  const rows = await prisma.checkinDraft.findMany({ where: { consumedAt: null }, orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map((r) => {
    const p = r.payload as unknown as DraftPayload;
    return { id: r.id, queueNo: p.queueNo, name: p.name, device: `${p.brand} ${p.model}`, createdAt: r.createdAt };
  });
}

export interface DraftView {
  id: string;
  queueNo: string;
  createdAt: Date;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  source?: string;
  sourceOther?: string;
  brand: string;
  model: string;
  problems: string[];
  howDamaged?: string;
  wasWet: boolean | null;
  altPhone?: string;
  altRelation?: string;
  autoApproveLimitSen?: number;
  passwordMode: ParsedDraft["passwordMode"];
  consentMarketing: boolean;
  noticeVersion: string;
  signatureUrl: string;
  verified: boolean;
  existingCustomer: { id: string; name: string; activeTicketNumbers: string[]; tags: string[]; profileDiffs: ProfileDiff[] } | null;
  diagnosisFeeSen: number;
}

export async function draftView(draftId: string, storage: Storage = getStorage()): Promise<DraftView> {
  const row = await prisma.checkinDraft.findUnique({ where: { id: draftId } });
  if (!row || row.consumedAt) throw new Error("Draf tidak dijumpai");
  const p = row.payload as unknown as DraftPayload;
  const existing = await prisma.customer.findUnique({ where: { phone: p.phone } });
  let active: string[] = [];
  let returning = false;
  if (existing) {
    returning = await isReturningCustomer(existing.id);
    active = (
      await prisma.ticket.findMany({ where: { customerId: existing.id, status: { notIn: ["SELESAI", "DIBATALKAN"] } }, select: { number: true } })
    ).map((t) => t.number);
  }
  return {
    id: row.id,
    queueNo: p.queueNo,
    createdAt: row.createdAt,
    name: p.name,
    phone: p.phone,
    email: p.email,
    address: p.address,
    source: p.source,
    sourceOther: p.sourceOther,
    brand: p.brand,
    model: p.model,
    problems: p.problems,
    howDamaged: p.howDamaged,
    wasWet: p.wasWet,
    altPhone: p.altPhone,
    altRelation: p.altRelation,
    autoApproveLimitSen: p.autoApproveLimitSen,
    passwordMode: p.passwordMode,
    consentMarketing: p.consentMarketing,
    noticeVersion: p.noticeVersion,
    signatureUrl: await storage.signedUrl(p.signatureKey, 600),
    verified: !!existing && p.verifiedCustomerId === existing.id,
    existingCustomer: existing
      ? { id: existing.id, name: existing.name, activeTicketNumbers: active, tags: existing.tags, profileDiffs: profileDiffs(existing, p) }
      : null,
    diagnosisFeeSen: diagnosisFeeSen(returning),
  };
}

export interface ConfirmInput {
  priceItemId?: string;
  warrantyMonths: number;
  assignedTechId?: string;
  etaDone: Date;
  depositSen: number;
  depositMethod?: string;
  imei?: string;
  checklist: Record<string, string>;
  beforePhotoKeys: string[];
  /** Counter staff verified the customer face-to-face and links the draft to the existing customer. */
  linkInPerson?: boolean;
  /** Single-use BEFORE_PHOTOS override (manager/owner). */
  overrideId?: string;
  warningCodes?: string[];
  /** Returning customer typed different details: counter chose "Kemas kini profil" (audited customer.edit). */
  updateProfile?: boolean;
}

const CHECK_VALUES = ["OK", "ROSAK", "TAK_DAPAT_DIUJI"];

export async function confirmCheckin(draftId: string, input: ConfirmInput, staffId: string): Promise<{ ticketId: string; number: string }> {
  const row = await prisma.checkinDraft.findUnique({ where: { id: draftId } });
  if (!row || row.consumedAt) throw new Error("Draf tidak dijumpai atau sudah disahkan");
  const p = row.payload as unknown as DraftPayload;

  if (!(WARRANTY_OPTIONS as readonly number[]).includes(input.warrantyMonths)) throw new Error("Jaminan mesti 1, 3 atau 6 bulan");
  if (!Number.isInteger(input.depositSen) || input.depositSen < 0) throw new Error("Deposit tidak sah");
  if (input.depositSen > 0 && !(DEPOSIT_METHODS as readonly string[]).includes(input.depositMethod ?? "")) throw new Error("Sila pilih kaedah deposit");
  if (!(input.etaDone instanceof Date) || Number.isNaN(input.etaDone.getTime())) throw new Error("Sila isi anggaran siap");
  for (const k of CHECKLIST_ITEMS) if (!CHECK_VALUES.includes(input.checklist[k])) throw new Error(`Sila isi senarai semak: ${k}`);

  const keys = input.beforePhotoKeys.filter(Boolean);
  if (keys.length < 3 && !input.overrideId) throw new Error("Ambil 3 gambar SEBELUM dahulu");
  if (keys.length < 1) throw new Error("Sekurang-kurangnya 1 gambar diperlukan");
  if (new Set(keys).size !== keys.length || !keys.every((k) => k.startsWith("before/"))) throw new Error("Gambar SEBELUM tidak sah");

  const existing = await prisma.customer.findUnique({ where: { phone: p.phone } });
  const linked = !!existing && p.verifiedCustomerId === existing.id;
  if (existing && !linked) {
    if (!input.linkInPerson) throw new Error("Sahkan identiti pelanggan secara bersemuka dahulu");
  }

  if (input.assignedTechId) {
    const tech = await prisma.staff.findUnique({ where: { id: input.assignedTechId } });
    if (!tech || !tech.active || !tech.roles.includes("TECHNICIAN")) throw new Error("Sila pilih juruteknik yang sah");
  }
  let agreedSen: number | undefined;
  if (input.priceItemId) {
    const item = await prisma.priceItem.findUnique({ where: { id: input.priceItemId } });
    if (!item || !item.active) throw new Error("Item harga tidak sah");
    agreedSen = item.priceSen;
  }

  // Claim the draft first so two counters cannot confirm it twice; release on failure.
  const claim = await prisma.checkinDraft.updateMany({ where: { id: draftId, consumedAt: null }, data: { consumedAt: new Date() } });
  if (claim.count !== 1) throw new Error("Draf sudah disahkan");
  let ticket;
  try {
    const secret = p.secretSealed ? openSecret(p.secretSealed, vaultKey()) : undefined;
    ticket = await createTicket(
      {
        phone: p.phone,
        name: p.name,
        email: p.email,
        address: p.address,
        source: p.source,
        sourceOther: p.sourceOther,
        brand: p.brand,
        model: p.model,
        imei: input.imei || undefined,
        problems: p.problems,
        howDamaged: p.howDamaged,
        wasWet: p.wasWet ?? undefined,
        altPhone: p.altPhone,
        altRelation: p.altRelation,
        autoApproveLimitSen: p.autoApproveLimitSen,
        secret,
        agreedSen,
        priceItemId: input.priceItemId,
        depositSen: input.depositSen,
        depositMethod: input.depositSen > 0 ? input.depositMethod : undefined,
        warrantyMonths: input.warrantyMonths,
        assignedTechId: input.assignedTechId,
        etaDone: input.etaDone,
        checklist: input.checklist,
        termsAcceptedAt: new Date(p.termsAcceptedAt),
        signatureKey: p.signatureKey,
        beforePhotoKeys: keys,
        overrideId: input.overrideId,
        warningCodes: input.warningCodes,
      },
      staffId,
    );
  } catch (e) {
    // Only a failed createTicket releases the draft; once a ticket exists it must never be re-confirmable.
    await prisma.checkinDraft.updateMany({ where: { id: draftId }, data: { consumedAt: null } });
    throw e;
  }

  // Best-effort follow-ups: a failure here is logged, never retried into a duplicate ticket.
  const at = new Date(p.consentAt);
  try {
    await recordConsent(ticket.customerId, "SERVICE", true, "CHECKIN", { noticeVersion: p.noticeVersion, at });
    await recordConsent(ticket.customerId, "MARKETING", p.consentMarketing, "CHECKIN", { noticeVersion: p.noticeVersion, at });
  } catch (e) {
    console.error("recordConsent failed", ticket.id, e);
  }
  try {
    if (existing && !linked) await audit(staffId, "LINK_CUSTOMER_IN_PERSON", draftId);
  } catch (e) {
    console.error("audit failed", ticket.id, e);
  }
  if (existing && input.updateProfile) {
    // Identity is verified (OTP) or confirmed in person above; apply only the fields that differ.
    const diffs = profileDiffs(existing, p);
    try {
      if (diffs.length) await updateCustomerProfile(existing.id, staffId, Object.fromEntries(diffs.map((d) => [d.field, d.typed])), { checkRole: false });
    } catch (e) {
      console.error("profile update failed", ticket.id, e instanceof Error ? e.name : "Error");
    }
  }
  try {
    await linkQueueTicket(draftId, ticket.id);
  } catch (e) {
    console.error("queue link failed", ticket.id, e);
  }
  try {
    // Data minimisation: drop personal data and the sealed secret from the consumed draft.
    await prisma.checkinDraft.update({
      where: { id: draftId },
      data: { payload: { queueNo: p.queueNo, ticketId: ticket.id } as Prisma.InputJsonValue },
    });
  } catch (e) {
    console.error("draft scrub failed", draftId, e);
  }
  return { ticketId: ticket.id, number: ticket.number };
}

const STALE_DRAFT_MS = 24 * 3600_000;

/** Deletes unconsumed drafts older than 24 h together with their signature objects. Called by the Task 16 job runner. */
export async function purgeStaleDrafts(now: Date = new Date(), storage: Storage = getStorage()): Promise<number> {
  const stale = await prisma.checkinDraft.findMany({
    where: { consumedAt: null, createdAt: { lt: new Date(now.getTime() - STALE_DRAFT_MS) } },
  });
  for (const d of stale) {
    const key = (d.payload as unknown as Partial<DraftPayload>).signatureKey;
    if (key) await storage.delete(key);
  }
  if (stale.length) await prisma.checkinDraft.deleteMany({ where: { id: { in: stale.map((d) => d.id) } } });
  return stale.length;
}
