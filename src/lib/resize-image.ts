/** Pure sizing: scale down so the longest edge is ≤ max, keeping ratio; never upscale. */
export function targetSize(w: number, h: number, max: number): { w: number; h: number } {
  const longest = Math.max(w, h);
  if (longest <= max) return { w, h };
  const k = max / longest;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.8;

/** Browser-only: decode, downscale to longest edge ≤1600px and re-encode as JPEG q0.8. */
export async function resizeImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const { w, h } = targetSize(bmp.width, bmp.height, MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak disokong");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal mampat gambar"))), "image/jpeg", JPEG_QUALITY);
  });
}
