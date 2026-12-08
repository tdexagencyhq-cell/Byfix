import { requireStaff } from "@/server/session";

export default async function Page() {
  await requireStaff("checkin.confirm");
  return (
    <main>
      <h1 className="text-2xl font-semibold">Kaunter</h1>
      <p className="mt-2 text-byfix-muted">Akan datang</p>
    </main>
  );
}
