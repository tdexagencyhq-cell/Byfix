/** Money is stored as integer sen (RM1 = 100 sen). */

/** Display form: "RM 250.00". Negative amounts render as "-RM 30.00". */
export function formatRM(sen: number): string {
  const abs = Math.abs(Math.round(sen));
  const ringgit = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const body = `RM ${ringgit}.${cents}`;
  return sen < 0 ? `-${body}` : body;
}
