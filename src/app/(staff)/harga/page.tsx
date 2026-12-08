import { requireStaff } from "@/server/session";

export default async function Page() {
  await requireStaff("price.edit");
  return (
    <main>
      <h1 className="text-2xl font-semibold">Harga</h1>
      <p className="mt-2 text-byfix-muted">Akan datang</p>
    </main>
  );
}
