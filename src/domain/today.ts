export interface TodaySummary {
  siapBelumDiambil: number;
  kelulusanBelumDijawab: number;
  partLewat: number;
  lepasAnggaranSiap: number;
  nakBercakap: number;
  inboxBelumDiambil: number;
  diterimaHariIni: number;
  selesaiHariIni: number;
  dalamProses: number;
}

/** Salam by Asia/Kuala_Lumpur hour: pagi <12, petang 12-18, malam 19+. */
export function greetingWord(now: Date): "pagi" | "petang" | "malam" {
  const hour = (now.getUTCHours() + 8) % 24;
  return hour < 12 ? "pagi" : hour < 19 ? "petang" : "malam";
}

export function greeting(now: Date, name: string): string {
  return `Selamat ${greetingWord(now)}, ${name} 👋`;
}

export interface Phrase {
  key: "siap" | "kelulusan" | "part" | "eta" | "nakbercakap" | "inbox";
  text: string;
  href: string;
}

/** Only non-zero action phrases, each with its link. `inbox` hides the inbox phrase for roles without inbox.use. */
export function actionPhrases(s: TodaySummary, opts: { tickets: boolean; inbox: boolean }): Phrase[] {
  const all: [Phrase["key"], number, string, string, boolean][] = [
    ["siap", s.siapBelumDiambil, "fon siap belum diambil", "/papan?filter=siap", opts.tickets],
    ["kelulusan", s.kelulusanBelumDijawab, "kelulusan belum dijawab", "/papan?filter=kelulusan", opts.tickets],
    ["part", s.partLewat, "part lewat", "/papan?filter=part", opts.tickets],
    ["eta", s.lepasAnggaranSiap, "lepas anggaran siap", "/papan?filter=eta", opts.tickets],
    ["nakbercakap", s.nakBercakap, "pelanggan nak bercakap", "/papan?filter=nakbercakap", opts.tickets],
    ["inbox", s.inboxBelumDiambil, "perbualan belum diambil", "/inbox?filter=belum", opts.inbox],
  ];
  return all.filter(([, n, , , show]) => show && n > 0).map(([key, n, label, href]) => ({ key, text: `${n} ${label}`, href }));
}

export function sentence(phrases: Phrase[]): string {
  return phrases.map((p) => p.text).join(" · ");
}
