"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ROLE_LABELS } from "@/lib/nav";
import { createStaffAction, type StaffFormState } from "./actions";

export function StaffForm() {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(createStaffAction, {});
  return (
    <form action={action} className="space-y-4">
      <Input label="Nama" name="name" defaultValue={state.values?.name} required />
      <Input label="Nama pengguna" name="username" defaultValue={state.values?.username} autoComplete="off" required />
      <Input label="Kata laluan" name="password" type="password" autoComplete="new-password" />
      <fieldset>
        <legend className="text-sm text-byfix-muted">Peranan</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {Object.entries(ROLE_LABELS).map(([role, label]) => (
            <label key={role} className="flex items-center gap-2">
              <input type="checkbox" name="roles" value={role} defaultChecked={state.values?.roles.includes(role)} className="size-5 accent-[#E30613]" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {state.error && <p role="alert" className="text-sm text-byfix-red">{state.error}</p>}
      <Button type="submit" disabled={pending}>Tambah staf</Button>
    </form>
  );
}
