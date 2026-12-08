import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
};

export function Button({ variant = "primary", className, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-11 items-center justify-center rounded-lg px-5 text-base font-medium transition-colors disabled:opacity-50",
        variant === "primary"
          ? "bg-byfix-red text-byfix-white hover:bg-[#c20510]"
          : "border border-byfix-border bg-transparent text-byfix-white hover:bg-byfix-raised",
        className,
      )}
      {...rest}
    />
  );
}
