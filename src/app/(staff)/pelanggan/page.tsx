import { requireStaff } from "@/server/session";

export default async function Page() {
  await requireStaff("customer.view");
  return (
    <main>
      <h1 className="text-2xl font-semibold">Pelanggan</h1>
      <p className="mt-2 text-byfix-muted">Akan datang</p>
    </main>
  );
}
