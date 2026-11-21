/**
 * Run the evaluation and save ONE snapshot: frozen labels + one EvalRun row per method variant and split.
 *   npm run eval:run                                  -> TEST and DEV, all methods (default)
 *   npm run eval:run -- --split TEST --method keyword,llm
 * Methods: keyword, semantic, llm (or all). Refuses with fewer than 10 confirmed labels in a chosen split, or when
 * the labels in the database do not match the dataset definition. The semantic method needs APP_MODE=live once to
 * fill the embedding cache; later runs use the cache.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { getAiConfig } from "@/lib/ai/config";
import { db } from "@/lib/db/client";
import type { Split } from "@/lib/evaluation/dataset";
import { METHOD_FAMILIES, type MethodFamily } from "@/lib/evaluation/methods";
import { EvalRefusedError, runEvaluation } from "@/lib/evaluation/runner";

function pct(v: number | null | undefined): string {
  return v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(0)}%`;
}

async function main() {
  const { values } = parseArgs({
    options: { split: { type: "string", default: "all" }, method: { type: "string", default: "all" }, dataset: { type: "string" } },
  });
  const wantedSplits = values.split === "all" ? ["TEST", "DEV"] : (values.split ?? "").split(",").map((s) => s.trim().toUpperCase());
  if (wantedSplits.length === 0 || wantedSplits.some((s) => s !== "TEST" && s !== "DEV")) throw new Error("--split must be all, TEST, DEV or TEST,DEV");
  const wanted = values.method === "all" ? [...METHOD_FAMILIES] : (values.method ?? "").split(",").map((m) => m.trim().toUpperCase());
  const families = wanted.filter((m): m is MethodFamily => (METHOD_FAMILIES as readonly string[]).includes(m));
  if (families.length !== wanted.length || families.length === 0) throw new Error("--method must be all or a list of keyword, semantic, llm");

  const config = getAiConfig();
  const { snapshotId, runs } = await runEvaluation({ db, config, splits: [...new Set(wantedSplits)] as Split[], families, datasetVersion: values.dataset });
  console.log(`Snapshot ${snapshotId}: saved ${runs.length} evaluation run(s) on ${wantedSplits.join(" + ")}.`);
  for (const r of runs) {
    const name = `${r.config.split} ${r.config.name}`.padEnd(42);
    if (r.metrics.notRun) {
      console.log(`${name} NOT RUN: ${r.metrics.reason}`);
      continue;
    }
    if (r.metrics.incomplete) {
      console.log(`${name} INCOMPLETE: ${r.metrics.missing} of ${r.metrics.scorable} predictions missing (no metrics)`);
      continue;
    }
    const m = r.metrics;
    console.log(
      `${name} n=${m.n}  TP ${m.tp} FP ${m.fp} FN ${m.fn} TN ${m.tn}  precision ${pct(m.precision.value)}  recall ${pct(m.recall.value)}  F1 ${pct(m.f1.value)}  ` +
        `missed ${m.fn} of ${m.relevantTotal}  read ${m.mustRead.numerator} of ${m.n}${r.config.threshold !== undefined ? `  threshold ${r.config.threshold}` : ""}`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e instanceof EvalRefusedError ? `Refused: ${e.message}` : (e as Error).message);
    process.exitCode = e instanceof EvalRefusedError ? 2 : 1;
  })
  .finally(() => db.$disconnect());
