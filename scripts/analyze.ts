/**
 * CLI for the AI analysis pipeline.
 *   npm run analyze -- --limit 3 [--force] [--tender <id>] [--save-recordings]
 * APP_MODE=recorded replays saved answers only (no network). APP_MODE=live calls the configured provider.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { analyzeBatch, type AnalyzeOutcome } from "@/lib/ai/analyze";
import { getAiConfig } from "@/lib/ai/config";
import { getSpentEur } from "@/lib/ai/cost";
import { saveRecordings } from "@/lib/ai/providers";
import { db } from "@/lib/db/client";

function pad(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s.padEnd(n);
}

function row(o: AnalyzeOutcome): string {
  const quotes = o.totalQuotes === undefined ? "-" : `${o.verifiedQuotes}/${o.totalQuotes}`;
  const tokens = o.inputTokens === undefined ? "-" : `${o.inputTokens}/${o.outputTokens}`;
  const cost = o.costEur === undefined ? "-" : o.costEur.toFixed(6);
  const paid = o.paidEquivalentEur === undefined ? "-" : o.paidEquivalentEur.toFixed(6);
  return [
    pad(o.title, 44),
    pad(o.status, 16),
    pad(o.priority ?? "-", 17),
    pad(o.opportunityType ?? "-", 8),
    pad(o.suggestedBrand ?? "-", 15),
    pad(quotes, 6),
    pad(tokens, 11),
    pad(cost, 9),
    paid,
  ].join(" ");
}

async function main() {
  const { values } = parseArgs({
    options: {
      limit: { type: "string", default: "3" },
      force: { type: "boolean", default: false },
      tender: { type: "string" },
      "save-recordings": { type: "boolean", default: false },
    },
  });
  const config = getAiConfig();
  const limit = Number.parseInt(values.limit ?? "3", 10);
  if (!Number.isFinite(limit) || limit < 1) throw new Error("--limit must be a positive number");

  const ids = values.tender
    ? [values.tender]
    : (await db.tender.findMany({ select: { id: true }, orderBy: { importedAt: "asc" }, take: limit })).map((t) => t.id);

  console.log(
    `Mode ${config.mode} | provider ${config.mode === "recorded" ? "recorded" : config.provider} | model ${config.model} | ` +
      `billing tier ${config.billingTier} | budget cap EUR ${config.budgetCapEur} | max per run ${config.maxPerRun}`,
  );
  if (ids.length === 0) {
    console.log("No tenders in the database. Run `npm run seed:synthetic` or import tenders first.");
    return;
  }

  const outcomes = await analyzeBatch(ids, limit, { force: values.force, db, config });

  console.log(
    [pad("Title", 44), pad("Status", 16), pad("Priority", 17), pad("Type", 8), pad("Brand", 15), pad("Quotes", 6), pad("Tokens i/o", 11), pad("Cost EUR", 9), "Paid-equiv EUR"].join(" "),
  );
  for (const o of outcomes) {
    console.log(row(o));
    if (o.evidenceWarning) console.log(`  ! ${o.evidenceWarning}`);
    if (o.errorMessage && o.status !== "OK") console.log(`  ! ${o.errorMessage.slice(0, 200)}`);
  }
  console.log(
    `\nCost EUR = actual spend (0 on the free tier). Paid-equiv EUR = what the same tokens would cost on the paid tier ` +
      `(USD to EUR factor ${config.usdToEur} is an assumption). Total actual spend so far: EUR ${(await getSpentEur(db)).toFixed(6)}`,
  );

  if (values["save-recordings"]) {
    const recs = outcomes.flatMap((o) => o.recordings ?? []);
    if (recs.length > 0) {
      saveRecordings(config.recordingsFile, recs);
      console.log(`Saved ${recs.length} recording(s) to ${config.recordingsFile}`);
    }
  }
}

main()
  .catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
