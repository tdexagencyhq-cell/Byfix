import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getStaffForPledge } from "@/server/session";
import { firstNavHref } from "@/lib/nav";
import { acceptPledgeAction } from "./actions";

export default async function IkrarPage() {
  const staff = await getStaffForPledge();
  if (!staff) redirect("/login");
  if (staff.mustChangePassword) redirect("/kata-laluan");
  if (staff.privacyPledgedAt) redirect(firstNavHref(staff.roles));
  return (
    <main className="mx-auto max-w-xl">
      <Card>
        <h1 className="text-2xl font-semibold">Ikrar privasi &amp; kerahsiaan</h1>
        <p className="mt-4 text-lg">
          Saya tidak akan membuka aplikasi, gambar atau mesej peribadi pelanggan, dan tidak akan mendedahkan data pelanggan kepada sesiapa.
        </p>
        <form action={acceptPledgeAction} className="mt-6 space-y-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" name="agree" className="size-5 accent-[#E30613]" required />
            <span>Saya faham dan bersetuju</span>
          </label>
          <Button type="submit">Saya setuju</Button>
        </form>
      </Card>
    </main>
  );
}
