import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "red" | "success" | "warning";

const tones: Record<Tone, string> = {
  neutral: "border-byfix-border text-byfix-muted",
  red: "border-byfix-red text-byfix-white bg-byfix-red/20",
  success: "border-byfix-success text-byfix-success",
  warning: "border-byfix-warning text-byfix-warning",
};

export function Badge({ tone = "neutral", className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full border px-3 py-0.5 text-sm", tones[tone], className)}
      {...rest}
    />
  );
}
