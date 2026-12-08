import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runJobs } from "@/server/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function digest(s: string): Buffer {
  return createHash("sha256").update(s).digest();
}

/** Fails closed: an unset/empty secret rejects everything. Constant-time compare on fixed-length digests. */
function authorized(req: NextRequest): boolean {
  const secret = process.env.JOBS_SECRET ?? "";
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Tidak dibenarkan" }, { status: 401 });
  try {
    const result = await runJobs(new Date());
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Ralat dalaman" }, { status: 500 });
  }
}
