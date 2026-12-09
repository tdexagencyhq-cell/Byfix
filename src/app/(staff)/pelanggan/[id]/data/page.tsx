import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { hasMarketingConsent } from "@/server/consent";

export const dynamic = "force-dynamic";

const linkCls = "inline-flex min-h-11 items-center rounded-lg border border-byfix-border px-5 hover:bg-byfix-raised";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("customer.export");
  const { id } = await params;
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, name: true, anonymisedAt: true } });
  if (!c || c.anonymisedAt) notFound();
  const marketing = await hasMarketingConsent(c.id);
  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/pelanggan/${c.id}`} className="text-byfix-muted underline">← {c.name}</Link>
        <h1 className="text-2xl font-semibold">Data peribadi</h1>
      </div>
      <Card className="space-y-3">
        <p>Eksport semua data pelanggan ini (profil, tiket, persetujuan, mesej). Password, corak, nota staf dan kos tidak disertakan. Setiap muat turun direkod dalam log audit.</p>
        <div className="flex flex-wrap gap-3">
          <a className={linkCls} href={`/pelanggan/${c.id}/data/export?format=pdf`}>Muat turun PDF</a>
          <a className={linkCls} href={`/pelanggan/${c.id}/data/export?format=json`}>Muat turun JSON</a>
        </div>
      </Card>
      <Card>
        <p>Persetujuan pemasaran: <strong>{marketing ? "Bersetuju" : "Tidak bersetuju"}</strong></p>
      </Card>
    </main>
  );
}
