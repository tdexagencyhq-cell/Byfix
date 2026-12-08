import { NextResponse } from "next/server";
import { getStaff } from "@/server/session";
import { can } from "@/domain/permissions";
import { totalUnread } from "@/server/inbox";

export const dynamic = "force-dynamic";

export async function GET() {
  const staff = await getStaff();
  if (!staff || !can(staff.roles, "inbox.use")) return NextResponse.json({ unread: 0 }, { status: 401 });
  return NextResponse.json({ unread: await totalUnread() }, { headers: { "Cache-Control": "no-store" } });
}
