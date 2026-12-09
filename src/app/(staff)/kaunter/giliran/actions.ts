"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/server/session";
import { callNext } from "@/server/queue";

export async function callNextAction(): Promise<{ number: string | null }> {
  const staff = await requireStaff("checkin.confirm");
  const e = await callNext(staff.id);
  revalidatePath("/kaunter/giliran");
  return { number: e?.number ?? null };
}
