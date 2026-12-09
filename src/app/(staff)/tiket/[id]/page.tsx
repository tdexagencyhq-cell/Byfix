import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/session";
import { prisma } from "@/server/db";
import { getStorage } from "@/server/storage";
import { lookupPrices } from "@/server/price-list";
import { getTimeline, statusOptions } from "@/server/board";
import { ticketWarnings } from "@/server/warnings";
import { ticketCharge, type GradeOption } from "@/server/quotes";
import { canViewPassword, can } from "@/domain/permissions";
import { formatRM } from "@/domain/money";
import { formatPhone } from "@/domain/phone";
import { STATUS_LABEL } from "@/domain/status";
import { QC_VALUE_LABEL, type QcValue } from "@/domain/qc";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { AfterPhotos, QuoteStaffActions, PasswordReveal, PaymentForm, QcChecklist, QuoteForm, StatusPanel, TicketWarnings, NoteForm, ResendButton } from "./Panels";

export const dynamic = "force-dynamic";

const dtFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
const dFmt = new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("ticket.view");
  const { id } = await params;
  const t = await prisma.ticket.findUnique({
    where: { id },
    include: { customer: true, photos: { orderBy: { createdAt: "asc" } }, quotes: { orderBy: { sentAt: "desc" } } },
  });
  if (!t) notFound();

  const storage = getStorage();
  const url = (key: string) => storage.signedUrl(key, 3600);
  const before = await Promise.all(t.photos.filter((p) => p.phase === "BEFORE").map((p) => url(p.storageKey)));
  const after = await Promise.all(t.photos.filter((p) => p.phase === "AFTER").map((p) => url(p.storageKey)));
  const options = await statusOptions(t.id);
  const timeline = await getTimeline(t.id);
  const { warnings, acked } = await ticketWarnings(t.id);
  const canQuote = can(staff.roles, "ticket.quote") && ["DIAGNOSIS", "SEDANG_BAIKI", "TUNGGU_PART"].includes(t.status);
  // Cost is dropped here: grade cards carry only what the customer will also see.
  const gradeChoices: GradeOption[] = canQuote
    ? (await lookupPrices(t.brand, t.model)).map((p) => ({ id: p.id, repairType: p.repairType, grade: p.grade, priceSen: p.priceSen, warrantyMonths: p.warrantyMonths }))
    : [];
  const canPay = can(staff.roles, "payment.record") && (t.status === "SIAP_DIAMBIL" || t.status === "TIDAK_DAPAT_DIBAIKI") && t.paymentSen === null;
  const charge = canPay ? await ticketCharge(t) : null;
  const canReveal = canViewPassword(staff, t) && t.secretSealed !== null;
  const checklist = (t.checklist ?? {}) as Record<string, unknown>;
  const qcItems = (t.qcChecklist as { items?: Record<string, string> } | null)?.items ?? null;

  return (
    <main className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/papan" className="text-byfix-muted underline">← Papan</Link>
        <h1 className="text-2xl font-semibold">{t.number}</h1>
        <Badge tone="red">{STATUS_LABEL[t.status]}</Badge>
        {t.extraRefused && <Badge tone="warning">Pelanggan tolak kerosakan tambahan</Badge>}
      </div>

      <TicketWarnings ticketId={t.id} warnings={warnings} acked={acked.map((a) => a.code)} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Pelanggan &amp; peranti</h2>
          <p>{t.customer.name} · {formatPhone(t.customer.phone)}</p>
          {t.altPhone && <p className="text-byfix-muted">Alternatif: {formatPhone(t.altPhone)} {t.altRelation ? `(${t.altRelation})` : ""}</p>}
          <p className="mt-1 flex flex-wrap gap-1" aria-label="Tag pelanggan">{t.customer.tags.map((g) => <Badge key={g} tone="red">{g}</Badge>)}</p>
          <p className="mt-3">{t.brand} {t.model}{t.imei ? ` · IMEI ${t.imei}` : ""}</p>
          <p className="mt-1 text-byfix-muted">Masalah: {t.problems.join(", ")}</p>
          {t.howDamaged && <p className="text-byfix-muted">Cara rosak: {t.howDamaged}</p>}
          <p className="mt-1 text-byfix-muted">ETA siap: {dtFmt.format(t.etaDone)}{t.partsEta ? ` · Part: ${dFmt.format(t.partsEta)}` : ""}</p>
          <ul className="mt-3 grid grid-cols-2 gap-1 text-sm" aria-label="Senarai semak">
            {Object.entries(checklist).map(([k, v]) => (
              <li key={k}><span className="text-byfix-muted">{k}:</span> {String(v)}</li>
            ))}
          </ul>
          {canReveal && <PasswordReveal ticketId={t.id} />}
        </Card>

        <Card>
          <h2 className="mb-2 text-lg font-semibold">Status</h2>
          {can(staff.roles, "ticket.status") ? <StatusPanel ticketId={t.id} version={t.version} options={options} canOverride={can(staff.roles, "guard.override")} /> : <p className="text-byfix-muted">Anda tidak boleh menukar status</p>}
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Gambar</h2>
        <h3 className="mb-1 text-sm text-byfix-muted">SEBELUM ({before.length})</h3>
        <div className="mb-3 flex flex-wrap gap-2">
          {before.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt="Gambar sebelum" className="h-24 w-24 rounded-lg border border-byfix-border object-cover" />
          ))}
        </div>
        <h3 className="mb-1 text-sm text-byfix-muted">SELEPAS ({after.length}/3)</h3>
        <div className="mb-3 flex flex-wrap gap-2">
          {after.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt="Gambar selepas" className="h-24 w-24 rounded-lg border border-byfix-border object-cover" />
          ))}
        </div>
        {can(staff.roles, "ticket.status") && ["SEDANG_BAIKI", "QC", "SIAP_DIAMBIL"].includes(t.status) && <AfterPhotos ticketId={t.id} />}
      </Card>

      {(t.status === "QC" || t.qcChecklist !== null) && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Semakan selepas repair</h2>
          {t.status === "QC" && can(staff.roles, "ticket.status") ? (
            <QcChecklist ticketId={t.id} initial={qcItems} />
          ) : qcItems ? (
            <ul className="grid grid-cols-2 gap-1 text-sm" aria-label="Semakan selepas repair">
              {Object.entries(qcItems).map(([k, v]) => <li key={k}><span className="text-byfix-muted">{k}:</span> {QC_VALUE_LABEL[v as QcValue] ?? v}</li>)}
            </ul>
          ) : (
            <p className="text-byfix-muted">Belum dibuat</p>
          )}
        </Card>
      )}

      {t.quotes.length > 0 && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Sebut harga</h2>
          <ul className="space-y-2">
            {t.quotes.map((q) => (
              <li key={q.id} className="rounded-lg border border-byfix-border bg-byfix-raised p-3">
                <p>
                  {(q.items as { label: string }[]).map((i) => i.label).join(", ")} · <strong>{formatRM(q.extraSen)}</strong>{" "}
                  <Badge tone={q.decision === "SETUJU" || q.autoApproved ? "success" : q.decision === "TOLAK" ? "red" : "warning"}>
                    {q.autoApproved ? "Lulus automatik" : q.decision === "SETUJU" ? "Setuju" : q.decision === "TOLAK" ? "Tolak" : "Menunggu"}
                  </Badge>
                  {q.wantsCall && !q.decision && <Badge tone="red" className="ml-1">Nak bercakap</Badge>}
                </p>
                {q.decidedBy?.startsWith("tarik:") && <p className="text-sm text-byfix-muted">Ditarik balik oleh staf</p>}
                {q.decidedBy?.startsWith("staf:") && <p className="text-sm text-byfix-muted">Direkod oleh staf bagi pihak pelanggan</p>}
                {!q.autoApproved && !q.decision && (
                  <>
                    <p className="text-sm text-byfix-muted">Pautan kelulusan dihantar ke WhatsApp pelanggan. Keputusan melalui telefon direkod di bawah (wajib nota).</p>
                    {can(staff.roles, "ticket.quote") && (
                      <QuoteStaffActions
                        ticketId={t.id}
                        quoteId={q.id}
                        options={((q.gradeOptions as GradeOption[] | null) ?? []).map((o) => ({ id: o.id, label: `${o.grade ?? o.repairType} ${formatRM(o.priceSen)}` }))}
                      />
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {canQuote && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Kerosakan tambahan</h2>
          <QuoteForm ticketId={t.id} gradeChoices={gradeChoices} />
        </Card>
      )}

      {canPay && charge && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Rekod bayaran</h2>
          <dl className="mb-3 grid max-w-sm grid-cols-2 gap-1">
            <dt className="text-byfix-muted">Jumlah</dt><dd>{formatRM(charge.totalSen)}</dd>
            <dt className="text-byfix-muted">Yuran diagnosis</dt><dd>{charge.diagnosisFeeSen === 0 ? "Dikecualikan" : formatRM(charge.diagnosisFeeSen)}</dd>
            <dt className="text-byfix-muted">Deposit</dt><dd>{formatRM(t.depositSen)}</dd>
            <dt className="font-semibold">Baki</dt><dd className="font-semibold">{formatRM(charge.balanceSen)}</dd>
          </dl>
          <p className="mb-3 text-sm text-byfix-muted">Tiket ditutup (Selesai) sebaik bayaran direkod; pelanggan menerima invois dan waranti melalui WhatsApp.</p>
          <PaymentForm ticketId={t.id} balanceSen={charge.balanceSen} needsTest={!t.needsPassword} />
        </Card>
      )}

      {t.paymentSen !== null && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Bayaran direkod</h2>
          <p>{formatRM(t.paymentSen)} ({t.paymentMethod}){t.paidAt ? ` pada ${dtFmt.format(t.paidAt)}` : ""}</p>
          {t.warrantyEndsAt && <p className="text-byfix-muted">Jaminan sehingga {dFmt.format(t.warrantyEndsAt)}</p>}
        </Card>
      )}

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Aktiviti</h2>
        <NoteForm ticketId={t.id} />
        <ul className="mt-3 space-y-2">
          {timeline.map((i, n) => (
            <li key={n} className={`rounded-lg border bg-byfix-raised p-2 text-sm ${i.failed ? "border-byfix-red" : "border-byfix-border"}`}>
              <span className="block text-xs text-byfix-muted">{dtFmt.format(new Date(i.at))}</span>
              {i.text}
              {i.messageId && can(staff.roles, "message.resend") && <ResendButton ticketId={t.id} messageId={i.messageId} />}
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
