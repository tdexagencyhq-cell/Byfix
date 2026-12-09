"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { changePasswordAction, type PasswordState } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="mt-6 space-y-4">
      <Input label="Kata laluan semasa" name="current" type="password" autoComplete="current-password" required />
      <Input label="Kata laluan baharu (sekurang-kurangnya 10 aksara)" name="next" type="password" autoComplete="new-password" minLength={10} required />
      <Input label="Sahkan kata laluan baharu" name="confirm" type="password" autoComplete="new-password" required />
      {state.error && <p role="alert" className="text-sm text-byfix-red">{state.error}</p>}
      <Button type="submit" disabled={pending} className="w-full">Tukar kata laluan</Button>
    </form>
  );
}
