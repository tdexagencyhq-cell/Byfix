/** Default shop hours (Asia/Kuala_Lumpur), configurable in settings. */
export const DEFAULT_HOURS: { open: string; close: string } = { open: "10:00", close: "21:00" };

const TZ = "Asia/Kuala_Lumpur";

const WEEKDAY_FMT = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" });
const TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutes since midnight for an "HH:MM" string. */
function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Whether the shop is open at `now`.
 * Closed all Friday; otherwise open when open <= time < close, in Asia/Kuala_Lumpur.
 */
export function isShopOpen(now: Date, hours: { open: string; close: string }): boolean {
  if (WEEKDAY_FMT.format(now) === "Fri") return false;

  const [hh, mm] = TIME_FMT.format(now).split(":").map(Number);
  const minutes = hh * 60 + mm;
  return minutes >= toMinutes(hours.open) && minutes < toMinutes(hours.close);
}
