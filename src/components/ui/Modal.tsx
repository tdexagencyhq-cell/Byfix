"use client";
import { useRef, type ReactNode } from "react";
import { useDialog } from "./useDialog";

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode };

function ModalPanel({ onClose, title, children }: Omit<Props, "open">) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-lg rounded-xl border border-byfix-border bg-byfix-card p-6 focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Modal({ open, ...rest }: Props) {
  return open ? <ModalPanel {...rest} /> : null;
}
