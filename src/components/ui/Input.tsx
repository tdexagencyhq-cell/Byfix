import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Input({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm text-byfix-muted">
      {label}
      <input
        className={cn(
          "mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none",
          className,
        )}
        {...rest}
      />
    </label>
  );
}
