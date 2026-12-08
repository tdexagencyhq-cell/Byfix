import { NextResponse } from "next/server";
import { LocalDiskStorage, verifySignature } from "@/server/storage";

/** Serves LocalDiskStorage objects; requires a valid, unexpired HMAC signature. */
export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key: parts } = await ctx.params;
  let key: string;
  try {
    key = parts.map(decodeURIComponent).join("/");
  } catch {
    return new NextResponse("Tiada", { status: 404 });
  }
  const url = new URL(req.url);
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!verifySignature(key, exp, sig, process.env.SESSION_SECRET ?? "")) {
    return new NextResponse("Pautan tidak sah atau tamat tempoh", { status: 403 });
  }
  const body = await new LocalDiskStorage().get(key);
  if (!body) return new NextResponse("Tiada", { status: 404 });
  return new NextResponse(new Uint8Array(body), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=60", "x-content-type-options": "nosniff" },
  });
}
