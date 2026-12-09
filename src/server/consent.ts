import type { ConsentKind, ConsentSource } from "@prisma/client";
import { prisma } from "./db";
import { NOTICE_VERSION } from "@/content/notis-privasi";

type Db = Pick<typeof prisma, "consent">;

/** Appends a consent record (history is kept; the latest per kind is the current state). */
export async function recordConsent(
  customerId: string,
  kind: ConsentKind,
  granted: boolean,
  source: ConsentSource,
  opts: { noticeVersion?: string; at?: Date; db?: Db } = {},
): Promise<void> {
  await (opts.db ?? prisma).consent.create({
    data: { customerId, kind, granted, source, noticeVersion: opts.noticeVersion ?? NOTICE_VERSION, ...(opts.at && { at: opts.at }) },
  });
}

/** Current marketing choice: the latest MARKETING record wins; no record means no consent. */
export async function hasMarketingConsent(customerId: string): Promise<boolean> {
  const latest = await prisma.consent.findFirst({
    where: { customerId, kind: "MARKETING" },
    orderBy: [{ at: "desc" }, { id: "desc" }],
    select: { granted: true },
  });
  return latest?.granted ?? false;
}
