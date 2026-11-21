/**
 * Run the evaluation on one split and save EvalRun rows.
 *   npm run eval:run -- --split TEST --method all
 *   npm run eval:run -- --split DEV --method keyword,llm
 * Methods: keyword, semantic, llm (or all). Refuses to run with fewer than 10 confirmed labels in the split.
 * The semantic method needs APP_MODE=live once to fill the embedding cache; later runs use the cache.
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
    options: { split: { type: "string", default: "TEST" }, method: { type: "string", default: "all" }, dataset: { type: "string" } },
  });
  const split = values.split?.toUpperCase();
  if (split !== "TEST" && split !== "DEV") throw new Error("--split must be TEST or DEV");
  const wanted = values.method === "all" ? [...METHOD_FAMILIES] : (values.method ?? "").split(",").map((m) => m.trim().toUpperCase());
  const families = wanted.filter((m): m is MethodFamily => (METHOD_FAMILIES as readonly string[]).includes(m));
  if (families.length !== wanted.length || families.length === 0) throw new Error("--method must be all or a list of keyword, semantic, llm");

  const config = getAiConfig();
  const runs = await runEvaluation({ db, config, split: split as Split, families, datasetVersion: values.dataset });
  console.log(`Saved ${runs.length} evaluation run(s) on ${split}.`);
  for (const r of runs) {
    const name = `${r.config.name}`.padEnd(36);
    if (r.metrics.notRun) {
      console.log(`${name} NOT RUN: ${r.metrics.reason}`);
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
