import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";
import { ROLE_LABELS } from "@/lib/nav";
import { deactivateStaffAction, reactivateStaffAction } from "./actions";
import { ResetPassword } from "./ResetPassword";
import { StaffForm } from "./StaffForm";

export default async function StafPage() {
  const me = await requireStaff("staff.manage");
  const staff = await prisma.staff.findMany({ orderBy: { name: "asc" } });
  return (
    <main className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <Card>
        <h1 className="text-2xl font-semibold">Staf</h1>
        <table className="mt-4 w-full text-left">
          <thead className="text-sm text-byfix-muted">
            <tr>
              <th className="py-2">Nama</th>
              <th>Nama pengguna</th>
              <th>Peranan</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className="border-t border-byfix-border">
                <td className="py-3">{s.name}</td>
                <td>{s.username}</td>
                <td className="space-x-1">
                  {s.roles.map((r) => (
                    <Badge key={r}>{ROLE_LABELS[r]}</Badge>
                  ))}
                </td>
                <td>{s.active ? <Badge tone="success">Aktif</Badge> : <Badge tone="warning">Tidak aktif</Badge>}</td>
                <td className="space-y-2 py-2 text-right">
                  {s.id !== me.id && (
                    <>
                      {s.active ? (
                        <form action={deactivateStaffAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <Button type="submit" variant="secondary">Nyahaktif</Button>
                        </form>
                      ) : (
                        <form action={reactivateStaffAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <Button type="submit" variant="secondary">Aktifkan semula</Button>
                        </form>
                      )}
                      <ResetPassword staffId={s.id} name={s.name} />
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card>
        <h2 className="text-xl font-semibold">Tambah staf</h2>
        <div className="mt-4">
          <StaffForm />
        </div>
      </Card>
    </main>
  );
}
