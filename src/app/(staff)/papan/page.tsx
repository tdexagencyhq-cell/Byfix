import { requireStaff } from "@/server/session";
import { getBoard } from "@/server/board";
import { BoardClient } from "./BoardClient";

export const dynamic = "force-dynamic";

export default async function Page() {
  const staff = await requireStaff("ticket.status");
  const cards = await getBoard();
  return (
    <main>
      <h1 className="mb-4 text-2xl font-semibold">Papan Tiket</h1>
      <BoardClient cards={cards} staffId={staff.id} />
    </main>
  );
}
