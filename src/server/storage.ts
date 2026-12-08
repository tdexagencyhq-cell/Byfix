import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  signedUrl(key: string, seconds: number): Promise<string>;
  delete(key: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

/** `${phase}/${yyyy}/${mm}/${uuid}.jpg` */
export function makeObjectKey(phase: string, now: Date, uuid: string): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${phase.toLowerCase()}/${yyyy}/${mm}/${uuid}.jpg`;
}

export function signKey(key: string, exp: number, secret: string): string {
  if (!secret) throw new Error("SESSION_SECRET tidak ditetapkan");
  return createHmac("sha256", secret).update(`${key}\n${exp}`).digest("base64url");
}

export function verifySignature(key: string, exp: number, sig: string, secret: string, nowMs = Date.now()): boolean {
  if (!secret || !Number.isFinite(exp) || exp * 1000 < nowMs || !sig) return false;
  const expected = Buffer.from(signKey(key, exp, secret));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function safeKey(key: string): boolean {
  return /^[a-z0-9][a-z0-9/_.-]*$/i.test(key) && !key.split("/").some((p) => p === ".." || p === "." || p === "");
}

export class LocalDiskStorage implements Storage {
  constructor(
    private root = path.resolve(process.cwd(), ".data/uploads"),
    private secret = process.env.SESSION_SECRET ?? "",
  ) {}

  private file(key: string): string {
    if (!safeKey(key)) throw new Error("Kunci storan tidak sah");
    return path.join(this.root, key);
  }
  async put(key: string, body: Buffer, /* contentType unused */ ...[]): Promise<void> {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, body);
  }
  async signedUrl(key: string, seconds: number): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + seconds;
    return `/api/files/${key}?exp=${exp}&sig=${signKey(key, exp, this.secret)}`;
  }
  async delete(key: string): Promise<void> {
    await unlink(this.file(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
    });
  }
  async get(key: string): Promise<Buffer | null> {
    if (!safeKey(key)) return null;
    try {
      return await readFile(this.file(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
}

export class FakeStorage implements Storage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  async put(key: string, body: Buffer, contentType: string) {
    this.objects.set(key, { body, contentType });
  }
  async signedUrl(key: string, seconds: number) {
    return `fake://${key}?exp=${seconds}`;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
  async get(key: string) {
    return this.objects.get(key)?.body ?? null;
  }
}

export class S3Storage implements Storage {
  constructor(
    private bucket = process.env.S3_BUCKET ?? "",
    private opts = {
      endpoint: process.env.S3_ENDPOINT || undefined,
      accessKeyId: process.env.S3_ACCESS_KEY ?? "",
      secretAccessKey: process.env.S3_SECRET_KEY ?? "",
    },
  ) {}

  private async client() {
    const { S3Client } = await import("@aws-sdk/client-s3");
    return new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: this.opts.endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId: this.opts.accessKeyId, secretAccessKey: this.opts.secretAccessKey },
    });
  }
  async put(key: string, body: Buffer, contentType: string) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }
  async signedUrl(key: string, seconds: number) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
    return getSignedUrl(await this.client(), new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: seconds });
  }
  async delete(key: string) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async get(key: string) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    try {
      const r = await (await this.client()).send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return r.Body ? Buffer.from(await r.Body.transformToByteArray()) : null;
    } catch (e) {
      if ((e as { name?: string }).name === "NoSuchKey") return null;
      throw e;
    }
  }
}

let cached: Storage | undefined;
export function getStorage(): Storage {
  return (cached ??= process.env.S3_BUCKET ? new S3Storage() : new LocalDiskStorage());
}
