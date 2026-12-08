"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { loginAction, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={action} className="mt-6 space-y-4">
      <Input label="Nama pengguna" name="username" autoComplete="username" required />
      <Input label="Kata laluan" name="password" type="password" autoComplete="current-password" required />
      {state.error && (
        <p role="alert" className="text-sm text-byfix-red">{state.error}</p>
      )}
      <Button type="submit" disabled={pending} className="w-full">Log masuk</Button>
    </form>
  );
}
