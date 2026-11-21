/**
 * Analyse every notice of the evaluation dataset with the LLM pipeline (src/lib/ai/analyze.ts).
 *   APP_MODE=live npm run eval:analyze            -> live calls (free tier), in batches of AI_MAX_PER_RUN
 *   npm run eval:analyze                          -> recorded mode: replays only, no network
 * Idempotent: notices with a finished analysis for the same text, model and prompt are skipped.
 * All budget and safety rules of the pipeline apply unchanged.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { analyzeBatch, type AnalyzeOutcome } from "@/lib/ai/analyze";
import { getAiConfig } from "@/lib/ai/config";
import { getSpentEur } from "@/lib/ai/cost";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import { db } from "@/lib/db/client";
import { currentDatasetVersion } from "@/lib/evaluation/run-types";

async function main() {
  const { values } = parseArgs({ options: { dataset: { type: "string" } } });
  const config = getAiConfig();
  values.dataset ??= (await currentDatasetVersion(db)) ?? undefined;
  if (!values.dataset) throw new Error("No dataset. Run npm run eval:build-dataset first.");
  const labels = await db.evalLabel.findMany({
    where: { datasetVersion: values.dataset, tender: { dataCategory: "REAL_PUBLIC" } },
    select: { tenderId: true },
    orderBy: { createdAt: "asc" },
  });
  const ids = labels.map((l) => l.tenderId);
  console.log(`Dataset ${values.dataset}: ${ids.length} notices | mode ${config.mode} | model ${config.model} | tier ${config.billingTier} | batch ${config.maxPerRun}`);

  const outcomes: AnalyzeOutcome[] = [];
  for (let start = 0; start < ids.length; start += config.maxPerRun) {
    const batch = ids.slice(start, start + config.maxPerRun);
    console.log(`Batch ${start / config.maxPerRun + 1}: ${batch.length} notices`);
    const result = await analyzeBatch(batch, batch.length, { db, config });
    for (const o of result) console.log(`  ${o.status.padEnd(16)} ${String(o.priority ?? "-").padEnd(17)} ${o.title.slice(0, 60)}${o.errorMessage && o.status !== "OK" ? ` ! ${o.errorMessage.slice(0, 120)}` : ""}`);
    outcomes.push(...result);
    if (result.some((o) => o.status === "SKIPPED_BUDGET")) {
      console.log("Budget cap reached. Stopping.");
      break;
    }
  }

  // Summary from the saved rows (includes rows that were skipped because they already existed).
  const rows = await db.analysis.findMany({
    where: { tenderId: { in: ids }, method: "LLM", model: config.model, promptVersion: PROMPT_VERSION },
  });
  const tenders = await db.tender.findMany({ where: { id: { in: ids } }, select: { id: true, contentHash: true } });
  const hash = new Map(tenders.map((t) => [t.id, t.contentHash]));
  const current = rows.filter((r) => r.sourceHash === hash.get(r.tenderId));
  const byStatus: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  let verified = 0, quotes = 0, tokIn = 0, tokOut = 0, actual = 0, paid = 0, ms = 0;
  for (const r of current) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    if (r.status !== "OK") continue;
    byPriority[r.priority ?? "?"] = (byPriority[r.priority ?? "?"] ?? 0) + 1;
    const out = JSON.parse(r.output) as { evidence?: { verifiedCount: number; totalQuotes: number }; meta?: { paidEquivalentEur?: number } };
    verified += out.evidence?.verifiedCount ?? 0;
    quotes += out.evidence?.totalQuotes ?? 0;
    tokIn += r.inputTokens ?? 0;
    tokOut += r.outputTokens ?? 0;
    actual += r.costEur ?? 0;
    paid += out.meta?.paidEquivalentEur ?? 0;
    ms += r.durationMs ?? 0;
  }
  const ok = byStatus.OK ?? 0;
  console.log(`\nSaved analyses for the dataset (current text, model ${config.model}, prompt ${PROMPT_VERSION}): ${current.length} of ${ids.length}`);
  console.log("By status:", byStatus);
  console.log("By priority (OK only):", byPriority);
  console.log(`Verified quotes: ${verified} of ${quotes}${quotes ? ` (${((verified / quotes) * 100).toFixed(1)}%)` : ""}`);
  console.log(`Tokens in/out: ${tokIn} / ${tokOut} | model time: ${(ms / 1000).toFixed(1)} s total, ${ok ? (ms / ok / 1000).toFixed(2) : "-"} s per notice`);
  console.log(`Actual cost: EUR ${actual.toFixed(6)} | paid-equivalent: EUR ${paid.toFixed(6)} (USD->EUR factor ${config.usdToEur} is an assumption)`);
  console.log(`Total actual spend in the ledger: EUR ${(await getSpentEur(db)).toFixed(6)}`);
  console.log(`This run: ${outcomes.filter((o) => o.status === "OK" || o.status === "INVALID_OUTPUT").length} new finished analyses, ${outcomes.filter((o) => o.status === "ERROR").length} errors (run again to retry).`);
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
