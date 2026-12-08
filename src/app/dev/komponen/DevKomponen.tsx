"use client";
import { useRef, useState } from "react";
import { PhotoCapture, type Uploader } from "@/components/PhotoCapture";
import { PatternPad } from "@/components/PatternPad";
import { SignaturePad } from "@/components/SignaturePad";
import { ImeiScanner } from "@/components/ImeiScanner";
import { Card } from "@/components/ui/Card";
import type { DeviceSecret } from "@/domain/password-vault";

export function DevKomponen() {
  // Test-only failure injection: the 2nd upload call fails once. Never part of the production route.
  const calls = useRef(0);
  const uploader: Uploader = async () => {
    const n = ++calls.current;
    await new Promise((r) => setTimeout(r, 50));
    if (n === 2) throw new Error("gagal (ujian)");
    return `before/dev/foto-${n}.jpg`;
  };
  const [keys, setKeys] = useState<string[]>([]);
  const [secret, setSecret] = useState<DeviceSecret | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const [imei, setImei] = useState("");

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Komponen tangkapan</h1>
      <Card className="space-y-3">
        <h2 className="text-lg font-medium">Gambar</h2>
        <PhotoCapture phase="BEFORE" required={3} onChange={setKeys} uploader={uploader} />
        <p data-testid="keys">{JSON.stringify(keys)}</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-medium">Corak / PIN</h2>
        <PatternPad onChange={setSecret} />
        <p data-testid="secret">{JSON.stringify(secret)}</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-medium">Tandatangan</h2>
        <SignaturePad onChange={setSig} />
        <p data-testid="sig">{sig ? "ada" : "kosong"}</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-medium">IMEI</h2>
        <ImeiScanner onResult={setImei} />
        <p data-testid="imei">{imei}</p>
      </Card>
    </main>
  );
}
