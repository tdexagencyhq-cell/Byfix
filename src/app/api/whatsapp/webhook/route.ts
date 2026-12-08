import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { applyDeliveryStatus, handleInbound } from "@/server/inbox";
import { maskPhone, normalizePhone } from "@/domain/phone";
import type { MessageStatus } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 1024 * 1024;

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Meta webhook verification handshake. */
export function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WA_VERIFY_TOKEN ?? "";
  const given = p.get("hub.verify_token") ?? "";
  const challenge = p.get("hub.challenge");
  if (token && p.get("hub.mode") === "subscribe" && challenge !== null && safeEqual(given, token)) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

/** Reads the raw body, aborting as soon as it exceeds the cap. */
async function readCapped(req: NextRequest): Promise<Buffer | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY) return null;
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function validSignature(raw: Buffer, header: string | null, secret: string): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  return safeEqual(header.slice("sha256=".length), expected);
}

interface WaMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
}
interface WaStatus { id?: string; status?: string }
interface Payload {
  entry?: { changes?: { value?: { messages?: WaMessage[]; statuses?: WaStatus[] } }[] }[];
}

const PLACEHOLDER: Record<string, string> = {
  image: "[gambar]",
  audio: "[audio]",
  video: "[video]",
  document: "[dokumen]",
  sticker: "[pelekat]",
  location: "[lokasi]",
  contacts: "[kenalan]",
  reaction: "[reaksi]",
};

/** Text for any inbound type; media is never downloaded here. */
function bodyOf(m: WaMessage): string {
  if (m.type === "text") return m.text?.body?.slice(0, 4096) ?? "";
  if (m.type === "button") return m.button?.text ?? "[butang]";
  if (m.type === "interactive") return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "[butang]";
  return PLACEHOLDER[m.type ?? ""] ?? "[mesej]";
}

const STATUS_MAP: Record<string, MessageStatus> = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" };

export async function POST(req: NextRequest) {
  const secret = process.env.WA_APP_SECRET ?? "";
  if (!secret) return new NextResponse("Unauthorized", { status: 401 }); // fail closed
  const raw = await readCapped(req);
  if (!raw) return new NextResponse("Payload too large", { status: 413 });
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  let payload: Payload;
  try {
    payload = JSON.parse(raw.toString("utf8")) as Payload;
  } catch {
    return NextResponse.json({ ok: true }); // signed but unparsable: retrying will not help
  }

  let failed = false;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        const phone = normalizePhone(m.from ?? "");
        if (!phone || !m.id) continue;
        const ts = Number(m.timestamp);
        const at = Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date();
        try {
          await handleInbound(phone, bodyOf(m), at, m.id);
        } catch (err) {
          failed = true;
          console.error(`Inbox: gagal proses mesej masuk ${maskPhone(phone)} (${err instanceof Error ? err.name : "Error"})`);
        }
      }
      for (const s of change.value?.statuses ?? []) {
        const status = STATUS_MAP[s.status ?? ""];
        if (!status || !s.id) continue;
        try {
          await applyDeliveryStatus(s.id, status);
        } catch (err) {
          failed = true;
          console.error(`Inbox: gagal kemas kini status (${err instanceof Error ? err.name : "Error"})`);
        }
      }
    }
  }
  // 500 makes Meta retry; processing is idempotent on the message id.
  return failed ? new NextResponse("Error", { status: 500 }) : NextResponse.json({ ok: true });
}
