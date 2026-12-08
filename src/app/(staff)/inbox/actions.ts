"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/server/session";
import { GENERIC_ERROR, UserError } from "@/server/errors";
import { assignConversation, releaseConversation, replyInConversation, sendTicketTemplateInConversation } from "@/server/inbox";
import { can } from "@/domain/permissions";

type Result = { ok: true } | { ok: false; error: string };

async function run(fn: () => Promise<void>): Promise<Result> {
  try {
    await fn();
    revalidatePath("/inbox", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("inbox action failed", e instanceof Error ? e.name : "Error");
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function takeConversationAction(id: string, force = false): Promise<Result> {
  const s = await requireStaff("inbox.use");
  return run(() => assignConversation(id, s.id, { force: force && can(s.roles, "guard.override") }));
}

export async function releaseConversationAction(id: string): Promise<Result> {
  const s = await requireStaff("inbox.use");
  return run(() => releaseConversation(id, s.id, { force: can(s.roles, "guard.override") }));
}

export async function replyAction(id: string, body: string): Promise<Result> {
  const s = await requireStaff("inbox.use");
  return run(async () => void (await replyInConversation(id, s.id, body, { force: can(s.roles, "guard.override") })));
}

export async function sendTemplateAction(id: string, ticketId: string): Promise<Result> {
  const s = await requireStaff("inbox.use");
  return run(() => sendTicketTemplateInConversation(id, s.id, ticketId));
}
