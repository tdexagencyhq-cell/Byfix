import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { canSeeCost, marginSen } from "@/domain/price";
import { formatRM } from "@/domain/money";
import { ImportForm } from "./ImportForm";
import { updatePriceItemAction } from "./actions";

const LIMIT = 200;
const cellInput =
  "min-h-11 w-24 rounded-lg border border-byfix-border bg-byfix-raised px-2 text-byfix-white focus:border-byfix-red focus:outline-none";
const toRM = (sen: number) => (sen / 100).toFixed(2);

export default async function HargaPage({ searchParams }: { searchParams: Promise<{ brand?: string; model?: string }> }) {
  const me = await requireStaff("price.edit");
  const { brand = "", model = "" } = await searchParams;
  const showCost = canSeeCost(me.roles);
  const items = await prisma.priceItem.findMany({
    where: {
      brand: { contains: brand.trim(), mode: "insensitive" },
      model: { contains: model.trim(), mode: "insensitive" },
    },
    orderBy: [{ brand: "asc" }, { model: "asc" }, { repairType: "asc" }, { grade: "asc" }],
    take: LIMIT,
  });
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-semibold">Harga</h1>
      <Card>
        <h2 className="text-xl font-semibold">Import senarai harga (CSV)</h2>
        <div className="mt-4">
          <ImportForm />
        </div>
      </Card>
      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-byfix-muted">
            Tapis jenama
            <input name="brand" defaultValue={brand} className={`${cellInput} mt-1 block w-48`} />
          </label>
          <label className="text-sm text-byfix-muted">
            Tapis model
            <input name="model" defaultValue={model} className={`${cellInput} mt-1 block w-48`} />
          </label>
          <Button type="submit" variant="secondary">Tapis</Button>
        </form>
        <table className="mt-4 w-full text-left">
          <thead className="text-sm text-byfix-muted">
            <tr>
              <th className="py-2">Jenama</th>
              <th>Model</th>
              <th>Repair</th>
              <th>Gred</th>
              <th>Harga (RM)</th>
              {showCost && <th>Kos (RM)</th>}
              {showCost && <th>Margin</th>}
              <th>Jaminan (bulan)</th>
              <th>Aktif</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const m = marginSen(it);
              const f = `price-${it.id}`;
              return (
                <tr key={it.id} className="border-t border-byfix-border">
                  <td className="py-2">{it.brand}</td>
                  <td>{it.model}</td>
                  <td>{it.repairType}</td>
                  <td>{it.grade ? <Badge>{it.grade}</Badge> : "-"}</td>
                  <td>
                    <input form={f} name="price" aria-label="Harga" defaultValue={toRM(it.priceSen)} className={cellInput} />
                  </td>
                  {showCost && (
                    <td>
                      <input form={f} name="cost" aria-label="Kos" defaultValue={it.costSen == null ? "" : toRM(it.costSen)} className={cellInput} />
                    </td>
                  )}
                  {showCost && <td>{m == null ? "-" : formatRM(m)}</td>}
                  <td>
                    <input form={f} name="warranty" aria-label="Jaminan" type="number" min={0} defaultValue={it.warrantyMonths} className={cellInput} />
                  </td>
                  <td>
                    <input form={f} name="active" aria-label="Aktif" type="checkbox" defaultChecked={it.active} className="size-5 accent-[#E30613]" />
                  </td>
                  <td className="text-right">
                    <form id={f} action={updatePriceItemAction}>
                      <input type="hidden" name="id" value={it.id} />
                      <Button type="submit" variant="secondary">Simpan</Button>
                    </form>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-byfix-muted">Tiada item harga</td>
              </tr>
            )}
          </tbody>
        </table>
        {items.length === LIMIT && <p className="mt-2 text-sm text-byfix-muted">{`Memaparkan ${LIMIT} item pertama. Gunakan tapis untuk mengecilkan.`}</p>}
      </Card>
    </main>
  );
}
