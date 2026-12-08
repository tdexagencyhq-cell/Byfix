import { NextResponse } from "next/server";
import { getOtpSender } from "@/server/otp";
import { normalizePhone } from "@/domain/phone";

/** Test-only: reads the last fake OTP code. Exists only outside production and only when E2E=1. */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production" || process.env.E2E !== "1") {
    return new NextResponse("Not found", { status: 404 });
  }
  const phone = normalizePhone(new URL(req.url).searchParams.get("phone") ?? "");
  const sender = getOtpSender();
  // Duck-typed: class identity differs between Next route/action bundles.
  const code = phone && "last" in sender ? (sender as { last(p: string): string | undefined }).last(phone) : undefined;
  return NextResponse.json({ code: code ?? null });
}
