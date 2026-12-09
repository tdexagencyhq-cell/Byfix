import { redirect } from "next/navigation";
import { requireStaff } from "@/server/session";
import { ensureConversation } from "@/server/inbox";
import { UserError } from "@/server/errors";
import { AutoRefresh } from "./AutoRefresh";
import { ConversationList, parseFilter } from "./ConversationList";

export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string; filter?: string; phone?: string }> }) {
  const staff = await requireStaff("inbox.use");
  const sp = await searchParams;
  if (sp.phone) {
    // From the ticket drawer: open (or start) the conversation for this customer.
    try {
      const c = await ensureConversation(sp.phone);
      redirect(`/inbox/${c.id}`);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
    }
  }
  return (
    <main className="max-w-2xl">
      <AutoRefresh />
      <h1 className="mb-4 text-2xl font-semibold">Inbox WhatsApp</h1>
      <ConversationList staffId={staff.id} filter={parseFilter(sp.filter ?? sp.f)} />
    </main>
  );
}
