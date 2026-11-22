import Link from "next/link";
import { db } from "@/lib/db/client";
import { getAiConfig } from "@/lib/ai/config";
import { measuredPaidEquivalentUnitCost, measuredUnitCost } from "@/lib/business-case/model";
import { TRANSLATION_CALL_KEY_MARKER } from "@/lib/translation/version";
import Calculator from "./Calculator";

export const dynamic = "force-dynamic";
export const metadata = { title: "Business case · Tender Intelligence" };

export default async function BusinessCasePage() {
  const { provider, model } = getAiConfig();
  const rows = await db.aiCall.findMany({
    where: { provider, model, NOT: { analysisKey: { contains: TRANSLATION_CALL_KEY_MARKER } } },
    select: { tenderId: true, status: true, costEur: true, paidEquivalentEur: true },
  });
  return <article className="report">
    <h1>Business case</h1>
    <p>Compare the time needed to screen notices by hand with the time needed when the AI sorts them first. A person still glances at every notice; flagged notices get a closer look.</p>
    <Calculator cost={measuredUnitCost(rows)} paidEquivalent={measuredPaidEquivalentUnitCost(rows)} model={model} />
    <Link href="/sources">Sources &amp; methodology</Link>
  </article>;
}
