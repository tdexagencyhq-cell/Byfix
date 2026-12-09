"use server";
import { redirect } from "next/navigation";
import { getSession, getStaffForPledge } from "@/server/session";
import { changeOwnPassword } from "@/server/staff";
import { UserError } from "@/server/errors";
import { firstNavHref } from "@/lib/nav";

export type PasswordState = { error?: string };

export async function changePasswordAction(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const staff = await getStaffForPledge();
  if (!staff) redirect("/login");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next !== String(form.get("confirm") ?? "")) return { error: "Pengesahan kata laluan tidak sama" };
  let sv: number;
  try {
    sv = await changeOwnPassword(staff.id, current, next);
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    console.error("password change failed", e instanceof Error ? e.name : "Error");
    return { error: "Ralat, sila cuba lagi" };
  }
  // Keep this session; every other session of this staff member is now invalid.
  const session = await getSession();
  session.sv = sv;
  await session.save();
  redirect(staff.privacyPledgedAt ? firstNavHref(staff.roles) : "/ikrar");
}
