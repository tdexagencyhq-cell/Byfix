import { notFound } from "next/navigation";
import { tvState } from "@/server/queue";
import { tvTokenValid } from "@/server/tv";
import { TvClient } from "./TvClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Byfix · Giliran", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ k?: string | string[] }> }) {
  const { k } = await searchParams;
  if (!tvTokenValid(k)) notFound();
  const initial = await tvState(new Date());
  return <TvClient token={k as string} initial={initial} />;
}
