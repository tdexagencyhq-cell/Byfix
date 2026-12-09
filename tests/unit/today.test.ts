import { describe, expect, test } from "vitest";
import { actionPhrases, greeting, greetingWord, sentence, type TodaySummary } from "@/domain/today";
import { parseBoardFilter, startOfKlDay, endOfKlDay } from "@/domain/board";

// KL = UTC+8
const kl = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 8, h - 8, m));
const zero: TodaySummary = { siapBelumDiambil: 0, kelulusanBelumDijawab: 0, partLewat: 0, lepasAnggaranSiap: 0, nakBercakap: 0, inboxBelumDiambil: 0, diterimaHariIni: 0, selesaiHariIni: 0, dalamProses: 0 };

describe("greeting (KL time)", () => {
  test("pagi until 11:59, petang 12:00-18:59, malam from 19:00", () => {
    expect(greetingWord(kl(0))).toBe("pagi");
    expect(greetingWord(kl(11, 59))).toBe("pagi");
    expect(greetingWord(kl(12))).toBe("petang");
    expect(greetingWord(kl(18, 59))).toBe("petang");
    expect(greetingWord(kl(19))).toBe("malam");
    expect(greetingWord(kl(23, 59))).toBe("malam");
  });
  test("uses KL not UTC (UTC 17:00 is KL 01:00 next day = pagi)", () => {
    expect(greetingWord(new Date("2026-12-08T17:00:00Z"))).toBe("pagi");
  });
  test("full line", () => {
    expect(greeting(kl(9), "Aisyah")).toBe("Selamat pagi, Aisyah 👋");
  });
});

describe("sentence", () => {
  const all = { ...zero, siapBelumDiambil: 4, kelulusanBelumDijawab: 2, partLewat: 1 };
  test("only non-zero phrases joined with ' · '", () => {
    expect(sentence(actionPhrases(all, { tickets: true, inbox: true }))).toBe("4 fon siap belum diambil · 2 kelulusan belum dijawab · 1 part lewat");
  });
  test("all zero gives empty", () => {
    expect(actionPhrases(zero, { tickets: true, inbox: true })).toEqual([]);
  });
  test("links", () => {
    const p = actionPhrases({ ...zero, siapBelumDiambil: 1, inboxBelumDiambil: 3 }, { tickets: true, inbox: true });
    expect(p.map((x) => x.href)).toEqual(["/papan?filter=siap", "/inbox?filter=belum"]);
  });
  test("role gating hides ticket or inbox phrases", () => {
    const s = { ...all, inboxBelumDiambil: 5 };
    expect(sentence(actionPhrases(s, { tickets: false, inbox: true }))).toBe("5 perbualan belum diambil");
    expect(sentence(actionPhrases(s, { tickets: true, inbox: false }))).not.toContain("perbualan");
  });
});

test("KL day boundaries and filter parsing", () => {
  const d = new Date("2026-12-08T17:00:00Z"); // KL 9 Dec 01:00
  expect(new Date(startOfKlDay(d)).toISOString()).toBe("2026-12-08T16:00:00.000Z");
  expect(new Date(endOfKlDay(d)).toISOString()).toBe("2026-12-09T16:00:00.000Z");
  expect(parseBoardFilter("nakbercakap")).toBe("nakbercakap");
  expect(parseBoardFilter("xx")).toBe("semua");
});
