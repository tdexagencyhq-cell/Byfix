import type { Prisma, Source } from "@prisma/client";
import { prisma } from "./db";
import { audit } from "./audit";
import { UserError } from "./errors";
import { classifyQuery, addTagTo, MAX_TAG_LENGTH } from "@/domain/search";

export const SEARCH_LIMIT = 20;

export interface SearchResults {
  /** Set when the query is exactly one ticket number: caller navigates straight to it. */
  directTicketId: string | null;
  customers: { id: string; name: string; phone: string; tags: string[]; ticketCount: number }[];
  tickets: { id: string; number: string; device: string; customerName: string; status: string }[];
}

const EMPTY: SearchResults = { directTicketId: null, customers: [], tickets: [] };

/** `includeTickets` must be true only for staff holding ticket.view; otherwise only customers are returned. */
export async function globalSearch(q: string, opts: { includeTickets: boolean }): Promise<SearchResults> {
  const c = classifyQuery(q);
  if (c.kind === "empty") return EMPTY;
  if (!opts.includeTickets && (c.kind === "ticket" || c.kind === "imei")) return EMPTY;
  const ticketSelect = { id: true, number: true, brand: true, model: true, status: true, customer: { select: { name: true } } } as const;
  const custSelect = { id: true, name: true, phone: true, tags: true, _count: { select: { tickets: true } } } as const;
  const mapT = (t: { id: string; number: string; brand: string; model: string; status: string; customer: { name: string } }) => ({
    id: t.id, number: t.number, device: `${t.brand} ${t.model}`, customerName: t.customer.name, status: t.status,
  });
  const mapC = (x: { id: string; name: string; phone: string; tags: string[]; _count: { tickets: number } }) => ({
    id: x.id, name: x.name, phone: x.phone, tags: x.tags, ticketCount: x._count.tickets,
  });

  if (c.kind === "ticket") {
    const t = await prisma.ticket.findUnique({ where: { number: c.value }, select: ticketSelect });
    return t ? { directTicketId: t.id, customers: [], tickets: [mapT(t)] } : EMPTY;
  }
  if (c.kind === "imei") {
    const ts = await prisma.ticket.findMany({ where: { imei: c.value }, select: ticketSelect, orderBy: { createdAt: "desc" }, take: SEARCH_LIMIT });
    return { directTicketId: null, customers: [], tickets: ts.map(mapT) };
  }
  if (c.kind === "phone") {
    const cs = await prisma.customer.findMany({
      where: { anonymisedAt: null, ...(c.exact ? { phone: c.value } : { phone: { contains: c.value } }) },
      select: custSelect, orderBy: { name: "asc" }, take: SEARCH_LIMIT,
    });
    return { directTicketId: null, customers: cs.map(mapC), tickets: [] };
  }
  const cs = await prisma.customer.findMany({
    where: { anonymisedAt: null, name: { contains: c.value, mode: "insensitive" } },
    select: custSelect, orderBy: { name: "asc" }, take: SEARCH_LIMIT,
  });
  return { directTicketId: null, customers: cs.map(mapC), tickets: [] };
}

export interface CustomerRow {
  id: string; name: string; phone: string; source: Source; tags: string[]; ticketCount: number;
}

export async function listCustomers(opts: { q?: string; tag?: string; source?: Source }): Promise<CustomerRow[]> {
  const where: Prisma.CustomerWhereInput = { anonymisedAt: null };
  const c = classifyQuery(opts.q ?? "");
  if (c.kind === "phone") where.phone = c.exact ? c.value : { contains: c.value };
  else if (c.kind === "name") where.name = { contains: c.value, mode: "insensitive" };
  if (opts.tag) where.tags = { has: opts.tag };
  if (opts.source) where.source = opts.source;
  const rows = await prisma.customer.findMany({
    where, orderBy: { createdAt: "desc" }, take: 100,
    select: { id: true, name: true, phone: true, source: true, tags: true, _count: { select: { tickets: true } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, source: r.source, tags: r.tags, ticketCount: r._count.tickets }));
}

/** Loads a customer profile for staff and writes the PDPA audit entry. No cost/margin/password data is selected. */
export async function viewCustomerProfile(customerId: string, staffId: string) {
  const c = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true, name: true, phone: true, email: true, address: true, source: true, sourceOther: true, tags: true, createdAt: true,
      tickets: {
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, number: true, brand: true, model: true, imei: true, status: true, agreedSen: true, paymentSen: true, createdAt: true },
      },
    },
  });
  if (!c) return null;
  await audit(staffId, "customer.view", c.id);
  const devices = new Map<string, { brand: string; model: string; imei: string | null }>();
  for (const t of c.tickets) {
    const key = `${t.brand}|${t.model}|${t.imei ?? ""}`;
    if (!devices.has(key)) devices.set(key, { brand: t.brand, model: t.model, imei: t.imei });
  }
  const [spent, visitCount] = await Promise.all([
    prisma.ticket.aggregate({ where: { customerId: c.id, status: "SELESAI" }, _sum: { paymentSen: true } }),
    prisma.ticket.count({ where: { customerId: c.id } }),
  ]);
  return { ...c, devices: [...devices.values()], totalSpentSen: spent._sum.paymentSen ?? 0, visitCount };
}

export async function addCustomerTag(customerId: string, raw: string): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    // Row lock so concurrent adds cannot exceed the cap or duplicate.
    await tx.$queryRaw`SELECT id FROM "Customer" WHERE id = ${customerId} FOR UPDATE`;
    const c = await tx.customer.findUnique({ where: { id: customerId }, select: { tags: true } });
    if (!c) throw new UserError("Pelanggan tidak dijumpai");
    const r = addTagTo(c.tags, raw);
    if (!r.ok) throw new UserError(r.error);
    await tx.customer.update({ where: { id: customerId }, data: { tags: r.tags } });
    return r.tags;
  });
}

export async function removeCustomerTag(customerId: string, rawTag: string): Promise<string[]> {
  const tag = typeof rawTag === "string" ? rawTag.trim() : "";
  if (!tag || tag.length > MAX_TAG_LENGTH) throw new UserError("Tag tidak sah");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Customer" WHERE id = ${customerId} FOR UPDATE`;
    const c = await tx.customer.findUnique({ where: { id: customerId }, select: { tags: true } });
    if (!c) throw new UserError("Pelanggan tidak dijumpai");
    const tags = c.tags.filter((t) => t !== tag);
    await tx.customer.update({ where: { id: customerId }, data: { tags } });
    return tags;
  });
}
