"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { callNextAction } from "./actions";

export function CallNextButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="flex items-center gap-4">
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await callNextAction();
            setMsg(r.number ? `Memanggil ${r.number}` : "Tiada pelanggan menunggu");
            router.refresh();
          })
        }
      >
        Panggil seterusnya
      </Button>
      <span role="status" className="text-byfix-muted">{msg}</span>
    </div>
  );
}
