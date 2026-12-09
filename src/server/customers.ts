import type { Customer, Source, Ticket } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { normalizePhone } from "@/domain/phone";
import { LIMITS } from "@/domain/checkin";
import { can } from "@/domain/permissions";
import { UserError } from "./errors";

export interface CustomerInput {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  source?: Source;
  sourceOther?: string;
}

type Db = Prisma.TransactionClient | typeof prisma;

export async function findOrCreateCustomer(
  input: CustomerInput,
  db: Db = prisma,
): Promise<{ customer: Customer; isNew: boolean }> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new Error("Nombor telefon tidak sah");
  const existing = await db.customer.findUnique({ where: { phone } });
  if (existing) return { customer: existing, isNew: false };
  if (!input.source) throw new Error("Sumber pelanggan wajib diisi");
  try {
    const customer = await db.customer.create({
      data: {
        phone,
        name: input.name,
        email: input.email,
        address: input.address,
        source: input.source,
        sourceOther: input.source === "LAIN_LAIN" ? input.sourceOther : undefined,
      },
    });
    return { customer, isNew: true };
  } catch (e) {
    // Lost a race with a concurrent create for the same phone.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && db === prisma) {
      const customer = await prisma.customer.findUniqueOrThrow({ where: { phone } });
      return { customer, isNew: false };
    }
    throw e;
  }
}

/** True when the customer already has at least one ticket created before now. */
export async function isReturningCustomer(customerId: string, db: Db = prisma): Promise<boolean> {
  const n = await db.ticket.count({ where: { customerId, createdAt: { lt: new Date() } } });
  return n >= 1;
}

export async function activeTicketsForPhone(phone: string): Promise<Ticket[]> {
  const normalized = normalizePhone(phone);
  if (!normalized) return [];
  return prisma.ticket.findMany({
    where: { customer: { phone: normalized }, status: { notIn: ["SELESAI", "DIBATALKAN"] } },
    orderBy: { createdAt: "desc" },
  });
}

export interface ProfilePatch {
  name?: string;
  email?: string | null;
  address?: string | null;
}

/** Validates with the check-in caps. Name cannot be emptied; email/address may be cleared (null or ""). */
export function cleanProfilePatch(p: ProfilePatch): { name?: string; email?: string | null; address?: string | null } {
  const out: { name?: string; email?: string | null; address?: string | null } = {};
  if (p.name !== undefined) {
    const name = String(p.name).trim();
    if (!name) throw new UserError("Sila isi nama");
    if (name.length > LIMITS.name) throw new UserError("Nama terlalu panjang");
    out.name = name;
  }
  if (p.email !== undefined) {
    const email = String(p.email ?? "").trim();
    if (email.length > LIMITS.email) throw new UserError("Emel terlalu panjang");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Emel tidak sah");
    out.email = email || null;
  }
  if (p.address !== undefined) {
    const address = String(p.address ?? "").trim();
    if (address.length > LIMITS.address) throw new UserError("Alamat terlalu panjang");
    out.address = address || null;
  }
  return out;
}

/**
 * Corrects a customer's profile (PDPA right of correction). Audited as customer.edit.
 * `opts.checkRole` re-checks customer.edit (OWNER/MANAGER) server-side; check-in passes false (counter, linked customer).
 */
export async function updateCustomerProfile(
  customerId: string,
  staffId: string,
  patch: ProfilePatch,
  opts: { checkRole?: boolean } = { checkRole: true },
): Promise<Customer> {
  if (opts.checkRole !== false) {
    const s = await prisma.staff.findUnique({ where: { id: staffId }, select: { roles: true, active: true } });
    if (!s || !s.active || !can(s.roles, "customer.edit")) throw new UserError("Tiada akses");
  }
  const data = cleanProfilePatch(patch);
  const c = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!c || c.anonymisedAt) throw new UserError("Pelanggan tidak dijumpai");
  const updated = await prisma.customer.update({ where: { id: customerId }, data });
  await prisma.auditLog.create({ data: { staffId, action: "customer.edit", targetId: customerId } });
  return updated;
}

export interface ProfileDiff {
  field: "name" | "email" | "address";
  label: string;
  stored: string | null;
  typed: string;
}

/** Typed (check-in) details that differ from the stored profile. Blank typed fields never count as a change. */
export function profileDiffs(
  stored: { name: string; email: string | null; address: string | null },
  typed: { name: string; email?: string; address?: string },
): ProfileDiff[] {
  const rows: [ProfileDiff["field"], string, string | null, string | undefined][] = [
    ["name", "Nama", stored.name, typed.name],
    ["email", "Emel", stored.email, typed.email],
    ["address", "Alamat", stored.address, typed.address],
  ];
  return rows
    .filter(([, , s, t]) => !!t && t.trim() !== "" && t.trim() !== (s ?? ""))
    .map(([field, label, s, t]) => ({ field, label, stored: s, typed: t!.trim() }));
}
