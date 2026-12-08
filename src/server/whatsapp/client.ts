export interface WhatsAppClient {
  sendTemplate(to: string, name: string, lang: "ms", params: string[]): Promise<{ id: string }>;
  sendText(to: string, body: string): Promise<{ id: string }>;
}

const GRAPH = "https://graph.facebook.com/v21.0";
/** Authentication-category templates must repeat the code in a copy-code button. */
const AUTH_TEMPLATES = new Set(["byfix_kod"]);

type FetchFn = typeof fetch;

/** Meta WhatsApp Cloud API. Never logs bodies or the token. */
export class CloudApiClient implements WhatsAppClient {
  constructor(
    private readonly phoneNumberId: string,
    private readonly token: string,
    private readonly fetchFn: FetchFn = (...a) => fetch(...a),
  ) {}

  private async post(payload: Record<string, unknown>): Promise<{ id: string }> {
    const res = await this.fetchFn(`${GRAPH}/${encodeURIComponent(this.phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(json.error?.message ?? `WhatsApp HTTP ${res.status}`);
    const id = json.messages?.[0]?.id;
    if (!id) throw new Error("WhatsApp tidak memulangkan ID mesej");
    return { id };
  }

  sendTemplate(to: string, name: string, lang: "ms", params: string[]) {
    const components: Record<string, unknown>[] = [
      { type: "body", parameters: params.map((text) => ({ type: "text", text })) },
    ];
    if (AUTH_TEMPLATES.has(name)) {
      components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: params[0] ?? "" }] });
    }
    return this.post({ to, type: "template", template: { name, language: { code: lang }, components } });
  }

  sendText(to: string, body: string) {
    return this.post({ to, type: "text", text: { body } });
  }
}

export interface FakeCall {
  to: string;
  name: string;
  params: string[];
}

/** Records calls; can be told to fail the next send(s). */
export class FakeWhatsAppClient implements WhatsAppClient {
  calls: FakeCall[] = [];
  texts: { to: string; body: string }[] = [];
  private failures: string[] = [];
  private n = 0;

  failNext(message = "gagal", times = 1): void {
    for (let i = 0; i < times; i++) this.failures.push(message);
  }
  reset(): void {
    this.calls = [];
    this.texts = [];
    this.failures = [];
  }
  private next(): { id: string } {
    const f = this.failures.shift();
    if (f !== undefined) throw new Error(f);
    return { id: `wamid.fake${++this.n}` };
  }
  async sendTemplate(to: string, name: string, _lang: "ms", params: string[]) {
    const r = this.next();
    this.calls.push({ to, name, params });
    return r;
  }
  async sendText(to: string, body: string) {
    const r = this.next();
    this.texts.push({ to, body });
    return r;
  }
}

class UnconfiguredClient implements WhatsAppClient {
  private fail(): never {
    throw new Error("WhatsApp belum dikonfigurasi");
  }
  async sendTemplate(): Promise<{ id: string }> {
    return this.fail();
  }
  async sendText(): Promise<{ id: string }> {
    return this.fail();
  }
}

const g = globalThis as unknown as { __waClient?: WhatsAppClient | null; __waFake?: FakeWhatsAppClient };

/** Tests/dev override. Pass null to restore env-based selection. */
export function setWhatsAppClient(c: WhatsAppClient | null): void {
  g.__waClient = c;
}

export function waConfigured(): boolean {
  return !!(process.env.WA_PHONE_NUMBER_ID && process.env.WA_TOKEN);
}

/** Cloud API only when WA_* env vars are set; otherwise a recording fake (dev/test) or a failing stub (production). */
export function getWhatsAppClient(): WhatsAppClient {
  if (g.__waClient) return g.__waClient;
  if (waConfigured()) return (g.__waClient = new CloudApiClient(process.env.WA_PHONE_NUMBER_ID!, process.env.WA_TOKEN!));
  if (process.env.NODE_ENV === "production") return new UnconfiguredClient();
  return (g.__waFake ??= new FakeWhatsAppClient());
}
