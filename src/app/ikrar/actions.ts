"use server";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { getStaff } from "@/server/session";
import { firstNavHref } from "@/lib/nav";

export async function acceptPledgeAction(form: FormData) {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  if (form.get("agree") !== "on") redirect("/ikrar");
  await prisma.staff.update({ where: { id: staff.id }, data: { privacyPledgedAt: new Date() } });
  redirect(firstNavHref(staff.roles));
}
