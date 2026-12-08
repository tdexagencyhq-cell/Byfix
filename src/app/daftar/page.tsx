import { listBrands } from "@/server/price-list";
import { CheckinKiosk } from "./CheckinKiosk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Daftar servis | Byfix" };

export default async function Page() {
  // Names only: the price list's cost columns never reach this public page.
  const brands = await listBrands();
  return (
    <main className="mx-auto max-w-xl">
      <CheckinKiosk brands={brands} />
    </main>
  );
}
