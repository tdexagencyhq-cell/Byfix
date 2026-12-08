"use client";
import { useRef, useState } from "react";

export function SignaturePad({ onChange }: { onChange: (pngDataUrl: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const activeId = useRef<number | null>(null);
  const [empty, setEmpty] = useState(true);

  function pt(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawing.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    activeId.current = e.pointerId;
    drawing.current = true;
    const ctx = canvas.current!.getContext("2d")!;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#000";
    const p = pt(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.01, p.y);
    ctx.stroke();
    dirty.current = true;
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || e.pointerId !== activeId.current) return;
    const ctx = canvas.current!.getContext("2d")!;
    const p = pt(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || e.pointerId !== activeId.current) return;
    drawing.current = false;
    activeId.current = null;
    if (dirty.current) {
      setEmpty(false);
      onChange(canvas.current!.toDataURL("image/png"));
    }
  }
  function clear() {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    dirty.current = false;
    setEmpty(true);
    onChange(null);
  }

  return (
    <div className="space-y-3">
      <canvas
        ref={canvas}
        width={600}
        height={240}
        data-testid="signature-canvas"
        aria-label="Ruang tandatangan"
        className="h-48 w-full max-w-xl touch-none rounded-xl border border-byfix-border bg-white"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <button
        type="button"
        onClick={clear}
        disabled={empty}
        className="min-h-11 rounded-lg border border-byfix-border px-4 text-byfix-white hover:bg-byfix-raised disabled:opacity-50"
      >
        Padam
      </button>
    </div>
  );
}
