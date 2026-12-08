/**
 * Malaysian phone numbers.
 * Stored form: digits only with country code 60 and no leading 0, e.g. "60123456789".
 */

/** Returns normalized "60XXXXXXXXX", or null if the input is not a valid MY number. */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  let subscriber: string;
  if (digits.startsWith("60")) {
    subscriber = digits.slice(2);
  } else if (digits.startsWith("0")) {
    subscriber = digits.slice(1);
  } else {
    return null;
  }
  // Tolerate "+60 0123..." style input where a trunk 0 follows the country code.
  if (digits.startsWith("600")) subscriber = digits.slice(3);
  if (!/^[1-9]\d{8,10}$/.test(subscriber)) return null;
  return `60${subscriber}`;
}

/** Display form of a normalized number: "012-345 6789" (10-digit) or "011-1234 5678" (11-digit). */
export function formatPhone(n: string): string {
  if (!/^60\d{9,11}$/.test(n)) return n;
  const national = `0${n.slice(2)}`;
  if (national.length === 11) {
    return `${national.slice(0, 3)}-${national.slice(3, 7)} ${national.slice(7)}`;
  }
  return `${national.slice(0, 3)}-${national.slice(3, 6)} ${national.slice(6)}`;
}

/** Public-page form: "012-*** 6789". Anything that is not a normalized number is fully masked. */
export function maskPhone(n: string): string {
  if (!/^60\d{9,11}$/.test(n)) return "***";
  const national = `0${n.slice(2)}`;
  return `${national.slice(0, 3)}-*** ${national.slice(-4)}`;
}
