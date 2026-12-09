import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { allowGlobal, BUSY_MESSAGE } from "@/server/public-limiter";
import { getStorage } from "@/server/storage";
import { approvedExtrasSen, repairProceeded } from "@/server/quotes";
import { paymentSummary } from "@/domain/fees";
import { formatRM } from "@/domain/money";
import { STATUS_LABEL, type TicketStatus } from "@/domain/status";
import { pickWarrantyMonths } from "@/domain/warranty";
import { SHOP } from "@/content/shop";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Status tiket Byfix",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer" as const,
};

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const STEPS: TicketStatus[] = ["DITERIMA", "DIAGNOSIS", "SEDANG_BAIKI", "QC", "SIAP_DIAMBIL", "SELESAI"];
const PHOTO_URL_SECONDS = 600;

/** Index of the last completed/active step for each status. */
function stepIndex(s: TicketStatus): number {
  if (s === "MENUNGGU_KELULUSAN" || s === "TUNGGU_PART" || s === "TIDAK_DAPAT_DIBAIKI") return 1;
  return Math.max(0, STEPS.indexOf(s));
}

function maskImei(imei: string): string {
  return `${"•".repeat(Math.max(0, imei.length - 4))}${imei.slice(-4)}`;
}

function fmtDate(d: Date): string {
  return new Intl.DateTimeFormat("ms-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric" }).format(d);
}

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

function ShopCard() {
  return (
    <section className="rounded-lg border border-byfix-border bg-byfix-card p-4 text-sm">
      <p className="font-semibold">{SHOP.name}</p>
      <p className="text-byfix-muted">{SHOP.address}</p>
      <a className="mt-1 inline-block text-byfix-white underline" href={SHOP.phoneLink}>
        {SHOP.phone}
      </a>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-1 ${strong ? "font-semibold" : ""}`}>
      <span className="text-byfix-muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) notFound();
  if (!allowGlobal("status-page", 600, 10 * 60_000)) {
    return (
      <main className="mx-auto max-w-md p-4 text-center">
        <p>{BUSY_MESSAGE}</p>
      </main>
    );
  }

  const t = await prisma.ticket.findUnique({
    where: { statusToken: token },
    select: {
      id: true,
      number: true,
      brand: true,
      model: true,
      imei: true,
      status: true,
      etaDone: true,
      partsEta: true,
      agreedSen: true,
      depositSen: true,
      paymentSen: true,
      isReturning: true,
      warrantyMonths: true,
      warrantyEndsAt: true,
      customer: { select: { name: true } },
      photos: { where: { phase: { in: ["BEFORE", "AFTER"] } }, orderBy: { createdAt: "asc" }, select: { phase: true, storageKey: true } },
      quotes: { select: { token: true, decision: true, autoApproved: true, chosenWarrantyMonths: true } },
    },
  });
  if (!t) notFound();

  const now = new Date();
  const cancelled = t.status === "DIBATALKAN";
  if (cancelled) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-4" style={{ fontFamily: FONT }}>
        <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
          <p className="inline-block rounded-full bg-byfix-red px-3 py-1 text-sm font-semibold" data-testid="status">
            {STATUS_LABEL[t.status]}
          </p>
        </section>
        <ShopCard />
      </main>
    );
  }
  const warrantyExpired = t.warrantyEndsAt !== null && t.warrantyEndsAt.getTime() < now.getTime();
  const showPhotos = !cancelled && !warrantyExpired;
  const storage = getStorage();
  const photos = showPhotos
    ? await Promise.all(t.photos.map(async (p) => ({ phase: p.phase, url: await storage.signedUrl(p.storageKey, PHOTO_URL_SECONDS) })))
    : [];

  const firstName = t.customer.name.trim().split(/\s+/)[0] ?? "";
  const idx = stepIndex(t.status);
  const pending = t.quotes.find((q) => q.decision === null && !q.autoApproved);
  const extras = await approvedExtrasSen(t.id);
  const proceeded = await repairProceeded(t);
  const noRepair = t.status === "TIDAK_DAPAT_DIBAIKI" || (t.status === "SELESAI" && !proceeded);
  const pay = paymentSummary({
    agreedSen: t.agreedSen,
    approvedExtrasSen: extras,
    repairProceeded: proceeded,
    noRepair,
    isReturning: t.isReturning,
    depositSen: t.depositSen,
    paymentSen: t.paymentSen,
  });
  const months = pickWarrantyMonths({
    chosenGradeMonths: t.quotes.find((q) => q.decision === "SETUJU" && q.chosenWarrantyMonths)?.chosenWarrantyMonths,
    ticketMonths: t.warrantyMonths,
  });
  const showAmounts = !cancelled;
  const showEta = !cancelled && t.status !== "SELESAI" && t.status !== "TIDAK_DAPAT_DIBAIKI";

  return (
    <main className="mx-auto max-w-md space-y-4 p-4" style={{ fontFamily: FONT }}>
      <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
        {firstName && <p className="text-sm text-byfix-muted">Hai {firstName}</p>}
        <h1 className="mt-1 text-2xl font-bold">{t.number}</h1>
        <p className="text-byfix-muted">
          {t.brand} {t.model}
        </p>
        {t.imei && <p className="mt-1 text-sm text-byfix-muted">IMEI {maskImei(t.imei)}</p>}
        <p className="mt-3 inline-block rounded-full bg-byfix-red px-3 py-1 text-sm font-semibold" data-testid="status">
          {STATUS_LABEL[t.status]}
        </p>
      </section>

      {!cancelled && (
        <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
          {t.status === "TIDAK_DAPAT_DIBAIKI" ? (
            <p>Maaf, peranti anda tidak dapat dibaiki. Sila hubungi kedai untuk maklumat lanjut.</p>
          ) : (
            <ol className="space-y-2">
              {STEPS.map((s, i) => (
                <li key={s} aria-current={i === idx ? "step" : undefined} className={`flex items-center gap-3 ${i <= idx ? "text-byfix-white" : "text-byfix-muted"}`}>
                  <span className={`h-3 w-3 rounded-full border ${i < idx ? "border-byfix-success bg-byfix-success" : i === idx ? "border-byfix-red bg-byfix-red" : "border-byfix-border"}`} />
                  <span className={i === idx ? "font-semibold" : ""}>{STATUS_LABEL[s]}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {t.status === "MENUNGGU_KELULUSAN" && (
        <section className="rounded-lg border border-byfix-warning bg-byfix-card p-4">
          <p className="font-semibold text-byfix-warning">Menunggu kelulusan</p>
          <p className="mt-1 text-sm">Kami memerlukan persetujuan anda untuk kerosakan tambahan.</p>
          {pending && (
            <a className="mt-3 inline-block rounded-md bg-byfix-red px-4 py-2 font-semibold" href={`/q/${pending.token}`}>
              Lihat dan luluskan
            </a>
          )}
        </section>
      )}
      {t.status === "TUNGGU_PART" && (
        <section className="rounded-lg border border-byfix-warning bg-byfix-card p-4">
          <p className="font-semibold text-byfix-warning">Tunggu part</p>
          <p className="mt-1 text-sm">{t.partsEta ? `Anggaran part sampai: ${fmtDate(t.partsEta)}` : "Kami sedang menunggu part tiba."}</p>
        </section>
      )}

      {showEta && (
        <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
          <Row label="Anggaran siap" value={fmtDate(t.etaDone)} />
        </section>
      )}

      {t.status === "SELESAI" && t.warrantyEndsAt && (
        <section className="rounded-lg border border-byfix-success bg-byfix-card p-4">
          <p className="font-semibold text-byfix-success">
            Jaminan {months} bulan · sah hingga {fmtDate(t.warrantyEndsAt)}
          </p>
        </section>
      )}

      {showAmounts && (
        <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
          <h2 className="mb-2 font-semibold">Bayaran</h2>
          {pay.agreedSen !== null && <Row label="Harga dipersetujui" value={formatRM(pay.agreedSen)} />}
          {pay.extrasSen > 0 && <Row label="Tambahan diluluskan" value={formatRM(pay.extrasSen)} />}
          {pay.diagnosisFeeSen !== null && <Row label="Yuran diagnosis" value={formatRM(pay.diagnosisFeeSen)} />}
          <Row label="Deposit" value={formatRM(pay.depositSen)} />
          {pay.paidSen !== null && <Row label="Telah dibayar" value={formatRM(pay.paidSen)} />}
          {pay.balanceSen !== null && <Row label="Baki" value={formatRM(pay.balanceSen)} strong />}
        </section>
      )}

      {photos.length > 0 && (
        <section className="rounded-lg border border-byfix-border bg-byfix-card p-4">
          <h2 className="mb-2 font-semibold">Gambar</h2>
          {(["BEFORE", "AFTER"] as const).map((phase) => {
            const list = photos.filter((p) => p.phase === phase);
            if (list.length === 0) return null;
            return (
              <div key={phase} className="mb-3">
                <p className="mb-1 text-sm text-byfix-muted">{phase === "BEFORE" ? "Sebelum" : "Selepas"}</p>
                <div className="grid grid-cols-3 gap-2">
                  {list.map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.url} src={p.url} alt={phase === "BEFORE" ? "Gambar sebelum" : "Gambar selepas"} className="aspect-square w-full rounded-md object-cover" referrerPolicy="no-referrer" />
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <ShopCard />
    </main>
  );
}
