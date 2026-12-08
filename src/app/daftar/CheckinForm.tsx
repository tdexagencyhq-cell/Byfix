"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PatternPad } from "@/components/PatternPad";
import { SignaturePad } from "@/components/SignaturePad";
import type { DeviceSecret } from "@/domain/password-vault";
import { PROBLEMS, SOURCES } from "@/domain/checkin";
import { NOTICE_BM, NOTICE_EN, DPO } from "@/content/notis-privasi";
import { TERMS_BM } from "@/content/terma";
import { lookupPhoneAction, modelsForBrandAction, sendOtpAction, submitCheckinDraft, verifyOtpAction } from "./actions";

const STEPS = ["Telefon", "Maklumat", "Peranti", "Alternatif", "Password", "Persetujuan"];
const OTHER = "Lain-lain";

const field = "mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none";

export function CheckinForm({ brands, onDone }: { brands: string[]; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ queueNo: string } | null>(null);

  // step 0
  const [phone, setPhone] = useState("");
  const [known, setKnown] = useState<{ masked: string } | null>(null);
  const [looked, setLooked] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [activeTickets, setActiveTickets] = useState<string[]>([]);
  // step 1
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [source, setSource] = useState("");
  const [sourceOther, setSourceOther] = useState("");
  // step 2
  const [brand, setBrand] = useState("");
  const [brandOther, setBrandOther] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [modelOther, setModelOther] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [problemOther, setProblemOther] = useState("");
  const [howDamaged, setHowDamaged] = useState("");
  const [wasWet, setWasWet] = useState("");
  // step 3
  const [altPhone, setAltPhone] = useState("");
  const [altRelation, setAltRelation] = useState("");
  const [autoApproveRm, setAutoApproveRm] = useState("");
  // step 4
  const [giveSecret, setGiveSecret] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<DeviceSecret | null>(null);
  // step 5
  const [lang, setLang] = useState<"BM" | "EN">("BM");
  const [consentService, setConsentService] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);

  const verified = token !== null;
  const isNew = looked && !known;
  const reqId = useRef(0);

  const brandName = brand === OTHER ? brandOther.trim() : brand;
  useEffect(() => {
    if (!brand || brand === OTHER) return;
    const id = ++reqId.current;
    modelsForBrandAction(brand).then((m) => {
      if (id === reqId.current) setModels(m);
    });
  }, [brand]);

  async function guarded(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch {
      setError("Sesuatu tidak kena, sila cuba lagi");
    } finally {
      setBusy(false);
    }
  }

  const checkPhone = () =>
    guarded(async () => {
      const r = await lookupPhoneAction(phone);
      if (!r.ok) return setError(r.error);
      setPhone(r.phone);
      setKnown(r.known ? { masked: r.masked } : null);
      setLooked(true);
      setOtpSent(false);
      setToken(null);
    });

  const sendCode = () =>
    guarded(async () => {
      const r = await sendOtpAction(phone);
      if (!r.ok) return setError(r.error);
      setOtpSent(true);
    });

  const verify = () =>
    guarded(async () => {
      const r = await verifyOtpAction(phone, code);
      if (!r.ok) return setError(r.error);
      setToken(r.token);
      if (r.profile) {
        setName(r.profile.name);
        setEmail(r.profile.email ?? "");
        setAddress(r.profile.address ?? "");
        setActiveTickets(r.profile.activeTicketNumbers);
      }
    });

  function next() {
    setError(null);
    if (step === 0 && !looked) return setError("Sila semak nombor telefon dahulu");
    if (step === 1) {
      if (!name.trim()) return setError("Sila isi nama");
      if (isNew && !source) return setError("Sila pilih bagaimana anda mengetahui kami");
      if (isNew && source === "LAIN_LAIN" && !sourceOther.trim()) return setError("Sila nyatakan sumber (Lain-lain)");
    }
    if (step === 2) {
      if (!brandName || !model) return setError("Sila pilih jenama dan model");
      if (model === OTHER && !modelOther.trim()) return setError("Sila taip model peranti");
      if (!problems.length) return setError("Sila pilih sekurang-kurangnya satu masalah");
      if (!wasWet) return setError("Sila jawab soalan air");
    }
    if (step === 3 && altPhone.trim() && !altRelation.trim()) return setError("Sila isi hubungan untuk nombor alternatif");
    if (step === 4) {
      if (giveSecret === null) return setError("Sila pilih pilihan password");
      if (giveSecret && !secret) return setError("Sila masukkan password atau corak");
    }
    setStep((s) => s + 1);
  }

  const submit = () =>
    guarded(async () => {
      if (!consentService) return setError("Sila bersetuju data anda diproses untuk servis ini");
      if (!termsAccepted) return setError("Sila setuju dengan terma servis");
      if (!signature) return setError("Sila tandatangan");
      const probs = problems.map((p) => (p === OTHER && problemOther.trim() ? `${OTHER}: ${problemOther.trim()}` : p));
      const r = await submitCheckinDraft(
        {
          phone, name, email, address, source: source || undefined, sourceOther,
          brand: brandName, model: model === OTHER ? modelOther.trim() : model, problems: probs, howDamaged, wasWet,
          altPhone, altRelation, autoApproveRm,
          passwordMode: !giveSecret ? "TIDAK_BERI" : secret?.kind === "PATTERN" ? "CORAK" : "PIN",
          consentService, consentMarketing, termsAccepted,
        },
        signature,
        giveSecret ? secret : null,
        token,
      );
      if (!r.ok) return setError(r.error);
      setDone({ queueNo: r.queueNo });
      onDone();
    });

  if (done) {
    return (
      <Card className="space-y-3 text-center">
        <h1 className="text-2xl font-semibold">Terima kasih</h1>
        <p className="text-xl" data-testid="queue">Nombor giliran {done.queueNo}. Sila tunggu di kaunter.</p>
        <p className="text-sm text-byfix-muted">Skrin ini akan dikosongkan secara automatik.</p>
      </Card>
    );
  }

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const notice = lang === "BM" ? NOTICE_BM : NOTICE_EN;

  return (
    <Card className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Daftar servis</h1>
        <p className="mt-1 text-sm text-byfix-muted">Langkah {step + 1} / {STEPS.length}: {STEPS[step]}</p>
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <Input label="Nombor telefon" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => { setPhone(e.target.value); setLooked(false); setKnown(null); setToken(null); setOtpSent(false); }} />
          {!looked && <Button onClick={checkPhone} disabled={busy || !phone.trim()}>Semak nombor</Button>}
          {looked && known && !verified && (
            <div className="space-y-3 rounded-lg border border-byfix-border bg-byfix-raised p-4">
              <p className="text-lg">Selamat kembali, {known.masked}</p>
              {!otpSent ? (
                <>
                  <Button onClick={sendCode} disabled={busy}>Hantar kod ke WhatsApp</Button>
                  <p className="text-sm text-byfix-muted">Tiada akses ke telefon ini? Teruskan tanpa kod; staf kaunter akan mengesahkan identiti anda.</p>
                </>
              ) : (
                <>
                  <Input label="Kod 6 digit" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                  <Button onClick={verify} disabled={busy || code.length !== 6}>Sahkan kod</Button>
                </>
              )}
            </div>
          )}
          {verified && (
            <div className="space-y-2">
              <p className="text-byfix-success">Nombor disahkan. Selamat kembali, {name}.</p>
              {activeTickets.length > 0 && (
                <p role="status" className="rounded-lg border border-byfix-warning p-3 text-byfix-warning">
                  Anda sudah ada repair dalam proses: {activeTickets.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <Input label="Nama" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <Input label="Emel (pilihan)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <Input label="Alamat (pilihan)" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" />
          <label className="block text-sm text-byfix-muted">
            Bagaimana anda mengetahui kami{isNew ? "" : " (pilihan)"}
            <select className={field} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Pilih…</option>
              {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          {source === "LAIN_LAIN" && <Input label="Nyatakan" value={sourceOther} onChange={(e) => setSourceOther(e.target.value)} />}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <label className="block text-sm text-byfix-muted">
            Jenama
            <select className={field} value={brand} onChange={(e) => { setBrand(e.target.value); setModel(e.target.value === OTHER ? OTHER : ""); setModels([]); }}>
              <option value="">Pilih…</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              <option value={OTHER}>{OTHER}</option>
            </select>
          </label>
          {brand === OTHER && <Input label="Taip jenama" value={brandOther} onChange={(e) => setBrandOther(e.target.value)} />}
          <label className="block text-sm text-byfix-muted">
            Model
            <select className={field} value={model} onChange={(e) => setModel(e.target.value)} disabled={!brand}>
              <option value="">Pilih…</option>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
              <option value={OTHER}>{OTHER}</option>
            </select>
          </label>
          {model === OTHER && <Input label="Taip model" value={modelOther} onChange={(e) => setModelOther(e.target.value)} />}
          <fieldset className="space-y-2">
            <legend className="text-sm text-byfix-muted">Masalah</legend>
            {PROBLEMS.map((p) => (
              <label key={p} className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="h-5 w-5 accent-[#E30613]" checked={problems.includes(p)} onChange={() => setProblems((l) => toggle(l, p))} />
                {p}
              </label>
            ))}
          </fieldset>
          {problems.includes(OTHER) && <Input label="Nyatakan masalah lain" value={problemOther} onChange={(e) => setProblemOther(e.target.value)} />}
          <label className="block text-sm text-byfix-muted">
            Macam mana boleh rosak?
            <textarea className={field} rows={3} value={howDamaged} onChange={(e) => setHowDamaged(e.target.value)} />
          </label>
          <fieldset>
            <legend className="text-sm text-byfix-muted">Pernah masuk air?</legend>
            <div className="mt-1 flex gap-3">
              {[["YA", "Ya"], ["TIDAK", "Tidak"], ["TAK_PASTI", "Tak pasti"]].map(([v, l]) => (
                <label key={v} className="flex min-h-11 items-center gap-2 rounded-lg border border-byfix-border px-4">
                  <input type="radio" name="wet" className="accent-[#E30613]" checked={wasWet === v} onChange={() => setWasWet(v)} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <Input label="Nombor alternatif (pilihan)" inputMode="tel" value={altPhone} onChange={(e) => setAltPhone(e.target.value)} />
          <Input label="Hubungan (cth. isteri, abang)" value={altRelation} onChange={(e) => setAltRelation(e.target.value)} />
          <Input label="Saya benarkan kerja tambahan sehingga RM (pilihan) tanpa dihubungi" inputMode="decimal" value={autoApproveRm} onChange={(e) => setAutoApproveRm(e.target.value)} />
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <p>Repair ini mungkin perlukan password.</p>
          <label className="flex min-h-11 items-center gap-3">
            <input type="radio" name="pw" className="accent-[#E30613]" checked={giveSecret === true} onChange={() => setGiveSecret(true)} />
            Lukis corak / PIN
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input type="radio" name="pw" className="accent-[#E30613]" checked={giveSecret === false} onChange={() => { setGiveSecret(false); setSecret(null); }} />
            Saya tak mahu beri (ujian dibuat depan saya semasa ambil)
          </label>
          {giveSecret && <PatternPad onChange={setSecret} />}
          {brandName.toLowerCase() === "samsung" && (
            <div className="rounded-lg border border-byfix-border bg-byfix-raised p-4 text-sm">
              <p className="font-medium">Samsung: hidupkan Maintenance Mode</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-byfix-muted">
                <li>Buka Tetapan, pilih Penjagaan bateri dan peranti.</li>
                <li>Pilih Mod Penyelenggaraan (Maintenance Mode).</li>
                <li>Tekan Hidupkan dan mulakan semula. Data peribadi anda tidak dapat dilihat.</li>
              </ol>
            </div>
          )}
        </div>
      )}

      {step === 5 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">{lang === "BM" ? "Notis Privasi" : "Privacy Notice"}</h2>
            <Button variant="secondary" onClick={() => setLang(lang === "BM" ? "EN" : "BM")}>{lang === "BM" ? "English" : "Bahasa Melayu"}</Button>
          </div>
          <div className="max-h-56 space-y-3 overflow-y-auto rounded-lg border border-byfix-border bg-byfix-raised p-4 text-sm" tabIndex={0} aria-label="Teks notis privasi">
            {notice.map((s) => (
              <section key={s.heading}>
                <h3 className="font-medium">{s.heading}</h3>
                {s.body.map((b) => <p key={b} className="mt-1 text-byfix-muted">{b}</p>)}
              </section>
            ))}
            <p className="text-byfix-muted">{DPO.title}: {DPO.name}, {DPO.phone}</p>
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[#E30613]" checked={consentService} onChange={(e) => setConsentService(e.target.checked)} />
            Saya bersetuju data saya diproses untuk servis ini
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[#E30613]" checked={consentMarketing} onChange={(e) => setConsentMarketing(e.target.checked)} />
            Saya mahu terima promosi Byfix melalui WhatsApp
          </label>
          <p className="rounded-lg border border-byfix-border p-3">Caj diagnosis RM20 (pelanggan baru) / RM10 — dikecualikan jika anda meneruskan repair.</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-byfix-muted">
            {TERMS_BM.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-[#E30613]" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} />
            Saya setuju dengan terma di atas
          </label>
          <div>
            <p className="mb-2 text-sm text-byfix-muted">Tandatangan</p>
            <SignaturePad onChange={setSignature} />
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-byfix-red">{error}</p>}

      <div className="flex justify-between gap-3">
        <Button variant="secondary" onClick={() => { setError(null); setStep((s) => s - 1); }} disabled={step === 0 || busy} className={step === 0 ? "invisible" : ""}>Kembali</Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={next} disabled={busy}>Seterusnya</Button>
        ) : (
          <Button onClick={submit} disabled={busy}>Hantar</Button>
        )}
      </div>
    </Card>
  );
}
