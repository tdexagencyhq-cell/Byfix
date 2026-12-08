import { redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { getStaff } from "@/server/session";
import { firstNavHref } from "@/lib/nav";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const staff = await getStaff();
  if (staff) redirect(firstNavHref(staff.roles));
  return (
    <main className="mx-auto max-w-md">
      <Card>
        <h1 className="text-2xl font-semibold">Log masuk staf</h1>
        <LoginForm />
      </Card>
    </main>
  );
}
