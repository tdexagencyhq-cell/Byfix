"use client";
import { useEffect, useRef, useState } from "react";
import { isValidImei } from "@/domain/imei";

export function ImeiScanner({ onResult }: { onResult: (imei: string) => void }) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop.current?.();
    };
  }, []);

  const invalid = touched && value.length > 0 && !isValidImei(value);

  function accept(v: string) {
    setValue(v);
    setTouched(true);
    if (isValidImei(v)) onResultRef.current(v);
  }

  async function startScan() {
    setNote(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setNote("Kamera tidak tersedia. Sila masukkan IMEI secara manual.");
      return;
    }
    setScanning(true);
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]);
      const reader = new BrowserMultiFormatReader(hints);
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: "environment" } },
        video.current!,
        (result) => {
          const text = result?.getText().replace(/\D/g, "");
          if (text && isValidImei(text)) {
            controls?.stop();
            stop.current = null;
            setScanning(false);
            accept(text);
          }
        },
      );
      if (!mounted.current) {
        controls.stop();
        return;
      }
      stop.current = () => controls.stop();
    } catch {
      if (!mounted.current) return;
      setScanning(false);
      setNote("Kamera tidak dapat dibuka. Sila masukkan IMEI secara manual.");
    }
  }
  function cancel() {
    stop.current?.();
    stop.current = null;
    setScanning(false);
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm text-byfix-muted">
        IMEI (15 digit)
        <input
          inputMode="numeric"
          maxLength={15}
          value={value}
          aria-invalid={invalid}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "");
            setValue(v);
            setTouched(v.length === 15);
            if (isValidImei(v)) onResultRef.current(v);
          }}
          className="mt-1 block min-h-11 w-full rounded-lg border border-byfix-border bg-byfix-raised px-3 text-base text-byfix-white focus:border-byfix-red focus:outline-none"
        />
      </label>
      {invalid && <p role="alert" className="text-sm text-byfix-red">IMEI tidak sah</p>}
      {note && <p className="text-sm text-byfix-warning">{note}</p>}
      <div className="flex gap-2">
        {scanning ? (
          <button type="button" onClick={cancel} className="min-h-11 rounded-lg border border-byfix-border px-4 text-byfix-white">
            Batal imbas
          </button>
        ) : (
          <button type="button" onClick={startScan} className="min-h-11 rounded-lg bg-byfix-red px-4 font-medium text-byfix-white">
            Imbas kod bar
          </button>
        )}
      </div>
      <video ref={video} muted playsInline className={scanning ? "w-full max-w-md rounded-lg" : "hidden"} />
    </div>
  );
}
