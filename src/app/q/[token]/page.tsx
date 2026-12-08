import { notFound } from "next/navigation";
import { publicQuoteView, verifyQuotePhone } from "@/server/quotes";
import { QuoteClient } from "./QuoteClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kelulusan kerosakan tambahan", robots: { index: false } };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ n?: string }>;
}) {
  const { token } = await params;
  const { n } = await searchParams;
  const view = await publicQuoteView(token);
  if (!view) notFound();
  const signedN = typeof n === "string" ? n : null;
  const knownPhone = verifyQuotePhone(token, signedN);
  return (
    <main className="mx-auto max-w-md p-4">
      <QuoteClient
        view={{ ...view, decidedAt: view.decidedAt?.toISOString() ?? null }}
        signedN={knownPhone ? signedN : null}
        knownPhone={knownPhone}
      />
    </main>
  );
}
