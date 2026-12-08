import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

// Halaman sementara; digantikan dengan skrin utama staf dalam tugasan kemudian.
export default function Home() {
  return (
    <main className="mx-auto max-w-2xl">
      <Card>
        <h1 className="text-2xl font-semibold">Selamat datang ke BYFIX</h1>
        <p className="mt-2 text-byfix-muted">Sistem pembaikan telefon.</p>
        <div className="mt-6">
          <Button>Mula</Button>
        </div>
      </Card>
    </main>
  );
}
