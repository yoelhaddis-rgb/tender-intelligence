import type { PrismaClient } from "@/generated/prisma/client";
import type { AiConfig } from "@/lib/ai/config";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import { CATALOG, CATALOG_VERSION } from "@/lib/catalog";
import type { Capability } from "@/lib/catalog/schema";
import type { Split } from "./dataset";
import {
  cosine, EMBEDDING_DIMS, EMBEDDING_MODEL, EMBEDDING_TASK, embedTexts, NotRunError, type EmbeddingProvider, type EmbeddingUsage,
} from "./embeddings";
import {
  catalogEmbeddingText, keywordPrediction, llmPrediction, semanticPrediction, VARIANTS, type MethodFamily, type VariantInfo,
} from "./methods";
import { computeMetrics, countScorableLabels, isConfirmed, tuneThreshold, type BinaryLabel } from "./metrics";
import { SUGGESTION_VERSION } from "./suggest";
import {
  currentDatasetVersion, EvalRefusedError, isTestDataset, MIN_CONFIRMED_LABELS,
  type ItemResult, type NotRunMetrics, type RunConfig, type RunCost, type RunMetrics, type RunSummary,
} from "./run-types";

export * from "./run-types";

type LoadedItem = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  text: string;
  contentHash: string;
  split: string;
  label: string | null;
  reviewStatus: string;
};

async function loadItems(db: PrismaClient, datasetVersion: string): Promise<LoadedItem[]> {
  const labels = await db.evalLabel.findMany({
    where: { datasetVersion },
    include: { tender: { select: { sourceId: true, title: true, analysisText: true, description: true, contentHash: true, dataCategory: true } } },
    orderBy: { createdAt: "asc" },
  });
  return labels
    // The real dataset only ever uses real public notices. Synthetic fixtures never enter the metrics.
    .filter((l) => isTestDataset(datasetVersion) || l.tender.dataCategory === "REAL_PUBLIC")
    .map((l) => ({
      tenderId: l.tenderId,
      publicationNumber: l.tender.sourceId,
      title: l.tender.title,
      text: l.tender.analysisText.trim() ? l.tender.analysisText : `${l.tender.title}\n${l.tender.description}`,
      contentHash: l.tender.contentHash,
      split: l.split,
      label: l.label,
      reviewStatus: l.reviewStatus,
    }));
}

function base(i: LoadedItem): Omit<ItemResult, "predicted" | "detail"> {
  return { tenderId: i.tenderId, publicationNumber: i.publicationNumber, title: i.title, label: i.label, reviewStatus: i.reviewStatus };
}

export type RunOptions = {
  db: PrismaClient;
  config: AiConfig;
  split: Split;
  families: MethodFamily[];
  datasetVersion?: string;
  catalog?: readonly Capability[];
  embeddingProvider?: EmbeddingProvider;
  embeddingCacheFile?: string;
};

/** Run the chosen methods on one split and save one EvalRun row per variant. */
export async function runEvaluation(opts: RunOptions): Promise<RunSummary[]> {
  const { db, split } = opts;
  const catalog = opts.catalog ?? CATALOG;
  const datasetVersion = opts.datasetVersion ?? (await currentDatasetVersion(db));
  if (!datasetVersion) throw new EvalRefusedError("No evaluation dataset yet. Run npm run eval:build-dataset first.");
  const all = await loadItems(db, datasetVersion);
  const items = all.filter((i) => i.split === split);
  const scorable = countScorableLabels(items);
  if (scorable < MIN_CONFIRMED_LABELS) {
    throw new EvalRefusedError(
      `Only ${scorable} confirmed label(s) in the ${split} split (Unsure does not count). ` +
        `Label at least ${MIN_CONFIRMED_LABELS} first at /evaluation/labels. No run was saved.`,
    );
  }

  const common = {
    datasetVersion, split, catalogVersion: CATALOG_VERSION, suggestionVersion: SUGGESTION_VERSION,
    ...(isTestDataset(datasetVersion) ? { testData: true } : {}),
  };
  const summaries: RunSummary[] = [];
  const save = async (
    v: VariantInfo,
    extra: Partial<RunConfig>,
    outcome: { results: ItemResult[]; cost: RunCost } | { notRun: string },
    startedAt: Date,
  ) => {
    const config: RunConfig = { family: v.family, variant: v.variant, name: v.name, rule: v.rule, primary: v.primary, ...common, ...extra };
    const metrics: RunMetrics | NotRunMetrics =
      "notRun" in outcome ? { notRun: true, reason: outcome.notRun } : { ...computeMetrics(outcome.results), cost: outcome.cost };
    const cost = "notRun" in outcome ? null : outcome.cost;
    const row = await db.evalRun.create({
      data: {
        method: v.family,
        config: JSON.stringify(config),
        datasetVersion,
        split,
        metrics: JSON.stringify(metrics),
        results: JSON.stringify("notRun" in outcome ? [] : outcome.results),
        inputTokens: cost?.inputTokens ?? null,
        outputTokens: cost?.outputTokens ?? null,
        // New spend of the run itself. LLM and embedding calls are already counted in the AiCall ledger.
        costEur: 0,
        durationMs: cost?.timeMs ?? null,
        startedAt,
        finishedAt: new Date(),
      },
    });
    summaries.push({ id: row.id, config, metrics });
  };

  for (const family of opts.families) {
    const variants = VARIANTS.filter((v) => v.family === family);
    const startedAt = new Date();

    if (family === "KEYWORD") {
      for (const v of variants) {
        const t0 = performance.now();
        const results = items.map((i) => ({ ...base(i), ...keywordPrediction(i.text, catalog, v.variant) }));
        const timeMs = Math.max(1, Math.round(performance.now() - t0));
        await save(v, {}, {
          results,
          cost: { actualEur: 0, paidEquivalentEur: 0, inputTokens: 0, outputTokens: 0, timeMs, note: "Runs locally. No AI calls." },
        }, startedAt);
      }
    }

    if (family === "LLM") {
      const model = opts.config.model;
      const rows = await db.analysis.findMany({
        where: { tenderId: { in: items.map((i) => i.tenderId) }, method: "LLM", model, promptVersion: PROMPT_VERSION, status: "OK" },
      });
      const hashOf = new Map(items.map((i) => [i.tenderId, i.contentHash]));
      const byTender = new Map(rows.filter((r) => r.sourceHash === hashOf.get(r.tenderId)).map((r) => [r.tenderId, r]));
      for (const v of variants) {
        if (byTender.size === 0) {
          await save(v, { model, promptVersion: PROMPT_VERSION }, {
            notRun: `No AI analysis with model ${model} and prompt ${PROMPT_VERSION} exists for these notices. Run APP_MODE=live npm run eval:analyze first.`,
          }, startedAt);
          continue;
        }
        let tokIn = 0, tokOut = 0, actual = 0, paid = 0, ms = 0;
        const results = items.map((i) => {
          const a = byTender.get(i.tenderId);
          if (a) {
            tokIn += a.inputTokens ?? 0;
            tokOut += a.outputTokens ?? 0;
            actual += a.costEur ?? 0;
            ms += a.durationMs ?? 0;
            const meta = (JSON.parse(a.output) as { meta?: { paidEquivalentEur?: number } }).meta;
            paid += meta?.paidEquivalentEur ?? 0;
          }
          return {
            ...base(i),
            predicted: llmPrediction(a?.priority ?? null, v.variant),
            detail: a ? `Priority ${a.priority}` : "Not analysed",
          };
        });
        await save(v, { model, promptVersion: PROMPT_VERSION }, {
          results,
          cost: {
            actualEur: actual, paidEquivalentEur: paid, inputTokens: tokIn, outputTokens: tokOut, timeMs: ms,
            note: `Measured tokens of the saved analyses (${byTender.size} of ${items.length} notices). Paid-equivalent uses the published price and an assumed USD→EUR factor.`,
          },
        }, startedAt);
      }
    }

    if (family === "SEMANTIC") {
      const v = variants[0];
      const extra: Partial<RunConfig> = { model: `${EMBEDDING_MODEL} (${EMBEDDING_DIMS} dims, ${EMBEDDING_TASK})` };
      try {
        const dev = all.filter((i) => i.split === "DEV");
        const devScorable = countScorableLabels(dev);
        if (devScorable < MIN_CONFIRMED_LABELS) {
          throw new NotRunError(`The threshold is chosen on the DEV split, which has only ${devScorable} confirmed label(s). Label at least ${MIN_CONFIRMED_LABELS} DEV notices first.`);
        }
        const needed = split === "DEV" ? dev : [...dev, ...items];
        const unique = [...new Map(needed.map((i) => [i.tenderId, i])).values()];
        const texts = [...catalog.map(catalogEmbeddingText), ...unique.map((i) => i.text)];
        const { vectors, usage } = await embedTexts(texts, {
          db, config: opts.config, provider: opts.embeddingProvider, cacheFile: opts.embeddingCacheFile,
        });
        const capVectors = vectors.slice(0, catalog.length);
        const scoreOf = new Map<string, { score: number; best: string }>();
        unique.forEach((item, idx) => {
          const v2 = vectors[catalog.length + idx];
          let best = -1, bestId = "";
          capVectors.forEach((cv, ci) => {
            const s = cosine(v2, cv);
            if (s > best) { best = s; bestId = catalog[ci].name; }
          });
          scoreOf.set(item.tenderId, { score: Math.round(best * 1e4) / 1e4, best: bestId });
        });
        const devScored = dev
          .filter((i) => isConfirmed(i.reviewStatus) && (i.label === "WORTH_REVIEWING" || i.label === "NOT_RELEVANT"))
          .map((i) => ({ score: scoreOf.get(i.tenderId)!.score, label: i.label as BinaryLabel }));
        const tuned = tuneThreshold(devScored);
        if (!tuned) throw new NotRunError("The DEV split has no confirmed relevant notice, so no threshold can be chosen.");
        const results = items.map((i) => {
          const s = scoreOf.get(i.tenderId)!;
          return { ...base(i), predicted: semanticPrediction(s.score, tuned.threshold), score: s.score, detail: `Closest: ${s.best} (${s.score.toFixed(3)})` };
        });
        const share = unique.length ? items.length / unique.length : 1;
        await save(v, {
          ...extra,
          threshold: tuned.threshold,
          thresholdRule: "Highest F1 on the DEV split; ties go to the lower threshold (fewer missed tenders).",
          devTuning: { n: devScored.length, f1: tuned.f1, precision: tuned.precision, recall: tuned.recall },
        }, {
          results,
          cost: costFromUsage(usage, share, items.length),
        }, startedAt);
      } catch (e) {
        if (!(e instanceof NotRunError)) throw e;
        await save(v, extra, { notRun: e.message }, startedAt);
      }
    }
  }
  return summaries;
}

function costFromUsage(usage: EmbeddingUsage, share: number, n: number): RunCost {
  return {
    actualEur: usage.actualEur,
    paidEquivalentEur: usage.upperBoundPaidEquivalentEur,
    inputTokens: usage.measuredInputTokens,
    outputTokens: 0,
    timeMs: Math.round(usage.totalEmbeddingMs * share),
    note:
      `${usage.newTexts} new and ${usage.cachedTexts} cached embedding(s) for ${n} notices plus the catalog. ` +
      `Paid-equivalent is an upper bound (1 token per byte, ${usage.upperBoundInputTokens} tokens) for embedding every text once. ` +
      (usage.newTexts === 0 ? "All vectors came from the cache, so this run made no calls." : usage.measuredInputTokens === null ? "The API did not report token counts." : `The API reported ${usage.measuredInputTokens} tokens for the new texts.`),
  };
}
