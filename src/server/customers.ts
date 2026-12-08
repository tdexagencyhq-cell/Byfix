import type { Customer, Source, Ticket } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { normalizePhone } from "@/domain/phone";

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
