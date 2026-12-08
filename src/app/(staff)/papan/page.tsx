import { requireStaff } from "@/server/session";

export default async function Page() {
  await requireStaff("ticket.status");
  return (
    <main>
      <h1 className="text-2xl font-semibold">Papan Tiket</h1>
      <p className="mt-2 text-byfix-muted">Akan datang</p>
    </main>
  );
}
