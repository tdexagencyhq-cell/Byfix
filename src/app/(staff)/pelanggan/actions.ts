"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/server/session";
import { GENERIC_ERROR, UserError } from "@/server/errors";
import { addCustomerTag, globalSearch, removeCustomerTag, type SearchResults } from "@/server/crm";

type Err = { ok: false; error: string };

export async function searchAction(q: string): Promise<({ ok: true } & SearchResults) | Err> {
  await requireStaff("customer.view");
  try {
    return { ok: true, ...(await globalSearch(String(q).slice(0, 100))) };
  } catch (e) {
    console.error("search failed", e instanceof Error ? e.name : "Error");
    return { ok: false, error: GENERIC_ERROR };
  }
}

async function tagRun(customerId: string, fn: () => Promise<string[]>): Promise<{ ok: true; tags: string[] } | Err> {
  try {
    const tags = await fn();
    revalidatePath(`/pelanggan/${customerId}`);
    revalidatePath("/pelanggan");
    return { ok: true, tags };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("tag action failed", e instanceof Error ? e.name : "Error");
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function addTagAction(customerId: string, tag: string) {
  await requireStaff("customer.tag");
  return tagRun(customerId, () => addCustomerTag(String(customerId), String(tag)));
}

export async function removeTagAction(customerId: string, tag: string) {
  await requireStaff("customer.tag");
  return tagRun(customerId, () => removeCustomerTag(String(customerId), String(tag)));
}
