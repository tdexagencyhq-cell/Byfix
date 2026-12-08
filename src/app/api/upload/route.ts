import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getStaff } from "@/server/session";
import { getStorage, makeObjectKey } from "@/server/storage";
import { MAX_UPLOAD_BYTES, validateUpload } from "@/server/upload-validation";

/**
 * Hook point for upload authorization. Currently only logged-in staff are allowed;
 * Task 10 extends this to accept a public check-in upload token.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Task 10 will read the request for an upload token
export async function authorizeUpload(_req: Request): Promise<boolean> {
  return (await getStaff()) !== null;
}

export async function POST(req: Request) {
  if (!(await authorizeUpload(req))) return NextResponse.json({ error: "Tidak dibenarkan" }, { status: 401 });
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "Fail melebihi 5 MB" }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak sah" }, { status: 400 });
  }
  const file = form.get("file");
  const phase = form.get("phase");
  if (!(file instanceof File)) return NextResponse.json({ error: "Fail diperlukan" }, { status: 400 });
  const check = validateUpload(file, typeof phase === "string" ? phase : null);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });
  const key = makeObjectKey(check.phase, new Date(), randomUUID());
  await getStorage().put(key, Buffer.from(await file.arrayBuffer()), "image/jpeg");
  return NextResponse.json({ key });
}
