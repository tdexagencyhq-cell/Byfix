import { NextResponse, type NextRequest } from "next/server";
import { getStaffForPledge } from "@/server/session";
import { can } from "@/domain/permissions";
import { exportCustomerData } from "@/server/pdpa";
import { UserError } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?format=json|pdf. customer.export (OWNER, MANAGER) only; every download is audited inside exportCustomerData. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffForPledge();
  if (!staff) return NextResponse.json({ error: "Sila log masuk" }, { status: 401 });
  if (staff.mustChangePassword) return NextResponse.json({ error: "Sila tukar kata laluan dahulu" }, { status: 403 });
  if (!staff.privacyPledgedAt) return NextResponse.json({ error: "Sila terima ikrar kerahsiaan dahulu" }, { status: 403 });
  if (!can(staff.roles, "customer.export")) return NextResponse.json({ error: "Tiada akses" }, { status: 403 });
  const { id } = await params;
  try {
    const { json, pdf } = await exportCustomerData(id, staff.id);
    const headers = { "Cache-Control": "no-store" };
    if (req.nextUrl.searchParams.get("format") === "pdf") {
      return new NextResponse(new Uint8Array(pdf), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="data-pelanggan.pdf"' } });
    }
    return new NextResponse(JSON.stringify(json, null, 2), { headers: { ...headers, "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="data-pelanggan.json"' } });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.message === "Tiada akses" ? 403 : 404 });
    console.error("export failed", e instanceof Error ? e.name : "Error");
    return NextResponse.json({ error: "Ralat, sila cuba lagi" }, { status: 500 });
  }
}
