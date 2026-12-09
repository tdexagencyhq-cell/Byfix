import Link from "next/link";
import { BrandShell } from "@/components/BrandShell";
import { Card } from "@/components/ui/Card";

export default function Forbidden() {
  return (
    <BrandShell>
    <main className="mx-auto max-w-xl">
      <Card>
        <h1 className="text-2xl font-semibold">Tiada akses</h1>
        <p className="mt-2 text-byfix-muted">Anda tidak mempunyai kebenaran untuk melihat halaman ini.</p>
        <Link href="/login" className="mt-4 inline-block text-byfix-red underline">Kembali</Link>
      </Card>
    </main>
    </BrandShell>
  );
}
