import { NextResponse, type NextRequest } from "next/server";
import { tvState } from "@/server/queue";
import { tvTokenValid } from "@/server/tv";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!tvTokenValid(req.nextUrl.searchParams.get("k"))) return new NextResponse(null, { status: 404 });
  const { serving, next, readyForPickup, avgWaitMin } = await tvState(new Date());
  return NextResponse.json(
    { serving, next, readyForPickup, avgWaitMin },
    { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } },
  );
}
