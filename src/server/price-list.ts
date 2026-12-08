import type { PriceItem } from "@prisma/client";
import { prisma } from "@/server/db";
import { defaultWarranty, parseCsv, parsePriceSen } from "@/domain/price";

export type PriceMapping = {
  brand: string;
  model: string;
  repairType: string;
  price: string;
  warrantyMonths?: string;
  grade?: string;
  cost?: string;
};

export type ImportResult = { created: number; updated: number; errors: { row: number; message: string }[] };

/** Upserts price items keyed on (brand, model, repairType, grade). Row numbers count the header as row 1. */
export async function importPriceCsv(csv: string, mapping: PriceMapping): Promise<ImportResult> {
  const [header, ...data] = parseCsv(csv);
  if (!header) throw new Error("Fail CSV kosong");
  const names = header.map((h) => h.trim());
  const col = (name: string | undefined, required: boolean) => {
    if (!name) return -1;
    const i = names.indexOf(name.trim());
    if (i < 0 && required) throw new Error(`Lajur tiada dalam CSV: ${name}`);
    return i;
  };
  const iBrand = col(mapping.brand, true);
  const iModel = col(mapping.model, true);
  const iRepair = col(mapping.repairType, true);
  const iPrice = col(mapping.price, true);
  const iWarranty = col(mapping.warrantyMonths, true);
  const iGrade = col(mapping.grade, true);
  const iCost = col(mapping.cost, true);

  const result: ImportResult = { created: 0, updated: 0, errors: [] };
  for (let n = 0; n < data.length; n++) {
    const r = data[n];
    const row = n + 2;
    const cell = (i: number) => (i < 0 ? "" : (r[i] ?? "").trim());
    const fail = (message: string) => result.errors.push({ row, message });

    const brand = cell(iBrand);
    const model = cell(iModel);
    const repairType = cell(iRepair);
    if (!brand || !model || !repairType) {
      fail("Jenama, model dan jenis repair wajib diisi");
      continue;
    }
    const priceSen = parsePriceSen(cell(iPrice));
    if (priceSen == null) {
      fail(`Harga tidak sah: ${cell(iPrice)}`);
      continue;
    }
    let costSen: number | undefined;
    if (iCost >= 0 && cell(iCost) !== "") {
      const c = parsePriceSen(cell(iCost));
      if (c == null) {
        fail(`Kos tidak sah: ${cell(iCost)}`);
        continue;
      }
      costSen = c;
    }
    let warranty: number | undefined;
    if (iWarranty >= 0 && cell(iWarranty) !== "") {
      if (!/^\d{1,3}$/.test(cell(iWarranty))) {
        fail(`Jaminan tidak sah: ${cell(iWarranty)}`);
        continue;
      }
      warranty = Number(cell(iWarranty));
    }
    const grade = cell(iGrade).toUpperCase() || null;

    // The DB index is NULLS NOT DISTINCT, so (…, null) is unique too; find-then-write handles null correctly.
    const existing = await prisma.priceItem.findFirst({ where: { brand, model, repairType, grade } });
    if (existing) {
      await prisma.priceItem.update({
        where: { id: existing.id },
        data: { priceSen, ...(costSen !== undefined && { costSen }), ...(warranty !== undefined && { warrantyMonths: warranty }) },
      });
      result.updated++;
    } else {
      await prisma.priceItem.create({
        data: { brand, model, repairType, grade, priceSen, costSen, warrantyMonths: warranty ?? defaultWarranty(grade) },
      });
      result.created++;
    }
  }
  return result;
}

/** All active items for a device, every grade of a repair side by side. */
export async function lookupPrices(brand: string, model: string): Promise<PriceItem[]> {
  return prisma.priceItem.findMany({
    where: { brand, model, active: true },
    orderBy: [{ repairType: "asc" }, { priceSen: "desc" }],
  });
}

export async function listBrands(): Promise<string[]> {
  const rows = await prisma.priceItem.findMany({ where: { active: true }, distinct: ["brand"], select: { brand: true }, orderBy: { brand: "asc" } });
  return rows.map((r) => r.brand);
}

export async function listModels(brand: string): Promise<string[]> {
  const rows = await prisma.priceItem.findMany({ where: { brand, active: true }, distinct: ["model"], select: { model: true }, orderBy: { model: "asc" } });
  return rows.map((r) => r.model);
}
