"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { importPriceCsv, type ImportResult, type PriceMapping } from "@/server/price-list";
import { parsePriceSen } from "@/domain/price";

export async function importPriceAction(
  csv: string,
  mapping: PriceMapping,
): Promise<ImportResult & { fatal?: string }> {
  await requireStaff("price.edit");
  try {
    const r = await importPriceCsv(csv, mapping);
    revalidatePath("/harga");
    return r;
  } catch (e) {
    return { created: 0, updated: 0, errors: [], fatal: e instanceof Error ? e.message : "Import gagal" };
  }
}

export async function updatePriceItemAction(form: FormData): Promise<void> {
  await requireStaff("price.edit");
  const id = String(form.get("id") ?? "");
  const price = parsePriceSen(String(form.get("price") ?? ""));
  const costRaw = String(form.get("cost") ?? "").trim();
  const cost = costRaw === "" ? null : parsePriceSen(costRaw);
  const warranty = Number(form.get("warranty"));
  if (!id || price == null || (costRaw !== "" && cost == null) || !Number.isInteger(warranty) || warranty < 0 || warranty > 120) {
    throw new Error("Data tidak sah");
  }
  await prisma.priceItem.update({
    where: { id },
    data: { priceSen: price, costSen: cost, warrantyMonths: warranty, active: form.get("active") === "on" },
  });
  revalidatePath("/harga");
}
