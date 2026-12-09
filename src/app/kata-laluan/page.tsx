import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { getStaffForPledge } from "@/server/session";
import { firstNavHref } from "@/lib/nav";
import { PasswordForm } from "./PasswordForm";

export const dynamic = "force-dynamic";

export default async function KataLaluanPage() {
  const staff = await getStaffForPledge();
  if (!staff) redirect("/login");
  return (
    <main className="mx-auto max-w-md">
      <Card>
        <h1 className="text-2xl font-semibold">Tukar kata laluan</h1>
        {staff.mustChangePassword ? (
          <p className="mt-3 text-byfix-warning">Kata laluan anda telah ditetapkan semula oleh pemilik. Sila tukar kepada kata laluan baharu sebelum meneruskan.</p>
        ) : (
          <p className="mt-3 text-byfix-muted">Semua sesi lain akaun anda akan dilog keluar.</p>
        )}
        <PasswordForm />
        {!staff.mustChangePassword && staff.privacyPledgedAt && (
          <Link href={firstNavHref(staff.roles)} className="mt-4 inline-block text-byfix-muted underline">Batal</Link>
        )}
      </Card>
    </main>
  );
}
