"use client";
import { useRef, type ReactNode } from "react";
import { useDialog } from "./useDialog";

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode };

function DrawerPanel({ onClose, title, children }: Omit<Props, "open">) {
  const ref = useRef<HTMLElement>(null);
  useDialog(ref, onClose);
  return (
    <div className="fixed inset-0 z-50 bg-black/70" onClick={onClose}>
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="ml-auto h-full w-full max-w-md overflow-y-auto border-l border-byfix-border bg-byfix-card p-6 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-xl font-semibold">{title}</h2>
        {children}
      </aside>
    </div>
  );
}

export function Drawer({ open, ...rest }: Props) {
  return open ? <DrawerPanel {...rest} /> : null;
}
