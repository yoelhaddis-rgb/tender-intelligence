import type { PrismaClient } from "@/generated/prisma/client";
import type { AiConfig } from "@/lib/ai/config";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import { CATALOG, CATALOG_VERSION } from "@/lib/catalog";
import type { Capability } from "@/lib/catalog/schema";
import type { Split } from "./dataset";
import { defaultDatasetDir, loadDefinition, readArchive, sha256, validateMembership } from "./definition";
import {
  cosine, EMBEDDING_DIMS, EMBEDDING_MODEL, EMBEDDING_TASK, embedTexts, NotRunError, type EmbeddingProvider, type EmbeddingUsage,
} from "./embeddings";
import {
  catalogEmbeddingText, keywordPrediction, llmPrediction, semanticPrediction, VARIANTS, type MethodFamily, type VariantInfo,
} from "./methods";
import { computeMetrics, countScorableLabels, isScorable, tuneThreshold, type BinaryLabel } from "./metrics";
import { scoringLabel, effectiveReviewStatus } from "./schema";
import { SUGGESTION_VERSION } from "./suggest";
import {
  currentDatasetVersion, evalTestMode, EvalRefusedError, isTestDataset, MIN_CONFIRMED_LABELS,
  type AnyRunMetrics, type CostBlock, type ItemResult, type RunConfig, type RunCost, type RunSummary, type SnapshotConfig, type SnapshotLabel,
} from "./run-types";

export * from "./run-types";

type LoadedItem = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  sourceUrl: string | null;
  text: string;
  contentHash: string;
  split: string;
  label: string | null;
  firstLabel: string | null;
  latestLabel: string | null;
  labelChanges: number;
  firstLabelProvenance: string | null;
  firstEnglish?: string | null;
  firstReadOriginal?: boolean | null;
  firstContentHash: string | null;
  /** Effective status: TEXT_CHANGED when the label was given on another text than the current one. */
  reviewStatus: string;
  labeler: string | null;
  note: string;
  labeledContentHash: string | null;
};

async function loadRows(db: PrismaClient, datasetVersion: string) {
  return db.evalLabel.findMany({
    where: { datasetVersion },
    include: {
      tender: { select: { source: true, sourceId: true, title: true, analysisText: true, description: true, contentHash: true, dataCategory: true, sourceUrl: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

function toItems(datasetVersion: string, rows: Awaited<ReturnType<typeof loadRows>>): LoadedItem[] {
  return rows
    // A real dataset only ever uses real public notices. Synthetic fixtures never enter the metrics.
    .filter((l) => isTestDataset(datasetVersion) || l.tender.dataCategory === "REAL_PUBLIC")
    .map((l) => ({
      tenderId: l.tenderId,
      publicationNumber: l.tender.sourceId,
      title: l.tender.title,
      sourceUrl: l.tender.sourceUrl,
      text: l.tender.analysisText.trim() ? l.tender.analysisText : `${l.tender.title}\n${l.tender.description}`,
      contentHash: l.tender.contentHash,
      split: l.split,
      label: scoringLabel(l, l.tender.contentHash),
      firstEnglish: l.firstEnglish, firstReadOriginal: l.firstReadOriginal, latestLabel: l.label, labelChanges: l.labelChanges, firstContentHash: l.firstContentHash, firstLabelProvenance: l.firstLabelProvenance,
      firstLabel: l.firstLabel,
      reviewStatus: effectiveReviewStatus(l, l.tender.contentHash),
      labeler: l.labeler,
      note: l.note,
      labeledContentHash: l.labeledContentHash,
    }));
}

function base(i: LoadedItem): Omit<ItemResult, "predicted" | "detail"> {
  return { tenderId: i.tenderId, publicationNumber: i.publicationNumber, title: i.title, label: i.label, reviewStatus: i.reviewStatus };
}

function frozenLabel(i: LoadedItem, splits: readonly string[]): SnapshotLabel {
  return {
    tenderId: i.tenderId, publicationNumber: i.publicationNumber, title: i.title, sourceUrl: i.sourceUrl, split: i.split,
    firstEnglish: i.firstEnglish, firstReadOriginal: i.firstReadOriginal, latestLabel: i.latestLabel, labelChanges: i.labelChanges, firstContentHash: i.firstContentHash, firstLabelProvenance: i.firstLabelProvenance,
    label: i.label, firstLabel: i.firstLabel, reviewStatus: i.reviewStatus, labeler: i.labeler, note: i.note,
    labeledContentHash: i.labeledContentHash, contentHash: i.contentHash, counted: splits.includes(i.split) && isScorable(i),
  };
}

/**
 * Metrics only when the method has a prediction for EVERY scorable notice. Otherwise the run is
 * INCOMPLETE and shows how many predictions are missing instead of numbers that are not comparable.
 */
export function metricsFor(results: readonly ItemResult[], cost: RunCost): AnyRunMetrics {
  const scorable = results.filter(isScorable);
  const missing = scorable.filter((r) => r.predicted === null);
  if (missing.length > 0) {
    return {
      incomplete: true,
      missing: missing.length,
      scorable: scorable.length,
      missingTenderIds: missing.map((r) => r.tenderId),
      reason: `Incomplete: ${missing.length} of ${scorable.length} predictions missing. No numbers are shown, because they would not be comparable.`,
      cost,
    };
  }
  return { ...computeMetrics(results), cost };
}

export type RunOptions = {
  db: PrismaClient;
  config: AiConfig;
  /** Splits to score in this snapshot. Default: TEST and DEV. */
  splits?: Split[];
  families: MethodFamily[];
  datasetVersion?: string;
  catalog?: readonly Capability[];
  embeddingProvider?: EmbeddingProvider;
  embeddingCacheFile?: string;
  /** Folder with dataset-<version>.json (default: src/fixtures/eval, or prisma/eval-cache for test data). */
  datasetDir?: string;
  env?: Record<string, string | undefined>;
};

export type RunResult = { snapshotId: string; runs: RunSummary[] };

type Outcome = { results: ItemResult[]; cost: RunCost } | { notRun: string };
type SaveFn = (split: Split, v: VariantInfo, extra: Partial<RunConfig>, outcome: Outcome, startedAt: Date) => Promise<void>;

/**
 * One evaluation snapshot: freeze the labels, run every chosen method on every chosen split, and save
 * one EvalRun row per variant and split, all with the same snapshot id. The snapshot becomes COMPLETE
 * only after all rows are saved; the page shows only the latest COMPLETE snapshot.
 */
export async function runEvaluation(opts: RunOptions): Promise<RunResult> {
  const { db } = opts;
  const splits: Split[] = opts.splits ?? ["TEST", "DEV"];
  const catalog = opts.catalog ?? CATALOG;
  const datasetVersion = opts.datasetVersion ?? (await currentDatasetVersion(db, opts.env));
  if (!datasetVersion) throw new EvalRefusedError("No evaluation dataset yet. Run npm run eval:build-dataset first.");

  if (isTestDataset(datasetVersion) && !evalTestMode(opts.env)) throw new EvalRefusedError("Test dataset requires test mode and e2e.db.");
  const def = loadDefinition(datasetVersion, opts.datasetDir ?? defaultDatasetDir(datasetVersion));
  if (!def) throw new EvalRefusedError(`No definition file for dataset ${datasetVersion}. Run npm run eval:build-dataset first.`);
  if (!isTestDataset(datasetVersion)) {
    try {
      readArchive(def, opts.datasetDir);
    } catch (error) {
      throw new EvalRefusedError(error instanceof Error ? error.message : "Cannot read the archived records.");
    }
  }
  const rows = await loadRows(db, datasetVersion);
  const problems = validateMembership(def, rows.map((r) => ({ publicationNumber: r.tender.sourceId, split: r.split })));
  const hashes = new Map(def.items.map(item => [item.publicationNumber, item.contentHash]));
  for (const { tender } of rows) {
    if (tender.contentHash !== hashes.get(tender.sourceId) || tender.contentHash !== sha256(tender.analysisText)) {
      problems.push(`Content drift for ${tender.sourceId}. Restore the archived version or build a new dataset.`);
    }
    if (!isTestDataset(datasetVersion) && (tender.source !== "TED" || tender.dataCategory !== "REAL_PUBLIC")) {
      problems.push(`Unexpected source for ${tender.sourceId}.`);
    }
  }
  if (problems.length > 0) {
    throw new EvalRefusedError(
      `The labels in the database do not match dataset ${datasetVersion} (${problems.length} problem(s)): ${problems.slice(0, 5).join(" ")} ` +
        "Run npm run eval:build-dataset to apply the definition. No run was saved.",
    );
  }
  const all = toItems(datasetVersion, rows);
  for (const split of splits) {
    const scorable = countScorableLabels(all.filter((i) => i.split === split));
    if (scorable < MIN_CONFIRMED_LABELS) {
      throw new EvalRefusedError(
        `Only ${scorable} confirmed label(s) in the ${split} split (Unsure and labels whose text changed do not count). ` +
          `Label at least ${MIN_CONFIRMED_LABELS} first at /evaluation/labels. No run was saved.`,
      );
    }
  }

  const testData = isTestDataset(datasetVersion);
  const snapshotConfig: SnapshotConfig = {
    datasetVersion, splits, families: opts.families, model: opts.config.model, promptVersion: PROMPT_VERSION,
    catalogVersion: CATALOG_VERSION, suggestionVersion: SUGGESTION_VERSION, testData,
  };
  const snapshot = await db.evalSnapshot.create({
    data: { datasetVersion, status: "RUNNING", config: JSON.stringify(snapshotConfig), labels: JSON.stringify(all.map(i => frozenLabel(i, splits))) },
  });

  const summaries: RunSummary[] = [];
  const save: SaveFn = async (split, v, extra, outcome, startedAt) => {
    const config: RunConfig = {
      family: v.family, variant: v.variant, name: v.name, rule: v.rule, primary: v.primary,
      datasetVersion, split, snapshotId: snapshot.id, catalogVersion: CATALOG_VERSION, suggestionVersion: SUGGESTION_VERSION,
      ...(testData ? { testData: true } : {}),
      ...extra,
    };
    const metrics: AnyRunMetrics = "notRun" in outcome ? { notRun: true, reason: outcome.notRun } : metricsFor(outcome.results, outcome.cost);
    const cost = "notRun" in outcome ? null : outcome.cost;
    const row = await db.evalRun.create({
      data: {
        snapshotId: snapshot.id,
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

  try {
    for (const split of splits) {
      const items = all.filter((i) => i.split === split);
      for (const family of opts.families) {
        await runFamily(family, split, items, all, opts, catalog, save);
      }
    }
  } catch (e) {
    await db.evalSnapshot.update({ where: { id: snapshot.id }, data: { status: "FAILED", finishedAt: new Date() } });
    throw e;
  }
  await db.evalSnapshot.update({ where: { id: snapshot.id }, data: { status: "COMPLETE", finishedAt: new Date() } });
  return { snapshotId: snapshot.id, runs: summaries };
}

async function runFamily(
  family: MethodFamily,
  split: Split,
  items: LoadedItem[],
  all: LoadedItem[],
  opts: RunOptions,
  catalog: readonly Capability[],
  save: SaveFn,
) {
  const { db } = opts;
  const variants = VARIANTS.filter((v) => v.family === family);
  const startedAt = new Date();

  if (family === "KEYWORD") {
    for (const v of variants) {
      const t0 = performance.now();
      const results = items.map((i) => ({ ...base(i), ...keywordPrediction(i.text, catalog, v.variant) }));
      const timeMs = Math.max(1, Math.round(performance.now() - t0));
      await save(split, v, {}, {
        results,
        cost: { actualEur: 0, paidEquivalentEur: 0, inputTokens: 0, outputTokens: 0, timeMs, note: "Runs locally. No AI calls." },
      }, startedAt);
    }
    return;
  }

  if (family === "LLM") {
    const model = opts.config.model;
    const rows = await db.analysis.findMany({
      where: { tenderId: { in: items.map((i) => i.tenderId) }, method: "LLM", model, promptVersion: PROMPT_VERSION, status: "OK" },
      orderBy: { createdAt: "asc" },
    });
    const hashOf = new Map(items.map((i) => [i.tenderId, i.contentHash]));
    // Only an analysis of the CURRENT notice text counts (sourceHash == contentHash). The newest one wins.
    const byTender = new Map(rows.filter((r) => r.sourceHash === hashOf.get(r.tenderId)).map((r) => [r.tenderId, r]));
    for (const v of variants) {
      if (byTender.size === 0) {
        await save(split, v, { model, promptVersion: PROMPT_VERSION }, {
          notRun: `No current AI analysis with model ${model} and prompt ${PROMPT_VERSION} exists for these notices. Run APP_MODE=live npm run eval:analyze first.`,
        }, startedAt);
        continue;
      }
      let tokIn = 0, tokOut = 0, actual = 0, paid = 0, ms = 0;
      const results = items.map((i) => {
        const a = byTender.get(i.tenderId);
        let explanation: string | null = null;
        if (a) {
          tokIn += a.inputTokens ?? 0;
          tokOut += a.outputTokens ?? 0;
          actual += a.costEur ?? 0;
          ms += a.durationMs ?? 0;
          const out = parseJson<{ explanation?: string; meta?: { paidEquivalentEur?: number } }>(a.output, {});
          paid += out.meta?.paidEquivalentEur ?? 0;
          explanation = out.explanation ?? null;
        }
        return {
          ...base(i),
          predicted: llmPrediction(a?.priority ?? null, v.variant),
          detail: a ? `Priority ${a.priority}` : "No current analysis",
          priority: a?.priority ?? null,
          explanation,
        };
      });
      await save(split, v, { model, promptVersion: PROMPT_VERSION }, {
        results,
        cost: {
          actualEur: actual, paidEquivalentEur: paid, inputTokens: tokIn, outputTokens: tokOut, timeMs: ms,
          note: `Measured tokens of the saved analyses (${byTender.size} of ${items.length} ${split} notices). Paid-equivalent uses the published price and an assumed USD→EUR factor.`,
        },
      }, startedAt);
    }
    return;
  }

  // SEMANTIC
  const v = variants[0];
  const extra: Partial<RunConfig> = { model: `${EMBEDDING_MODEL} (${EMBEDDING_DIMS} dims, ${EMBEDDING_TASK})` };
  try {
    const dev = all.filter((i) => i.split === "DEV");
    const devScorable = countScorableLabels(dev);
    if (devScorable < MIN_CONFIRMED_LABELS) {
      throw new NotRunError(`The threshold is chosen on the DEV split, which has only ${devScorable} confirmed label(s). Label at least ${MIN_CONFIRMED_LABELS} DEV notices first.`);
    }
    const eo = { db, config: opts.config, provider: opts.embeddingProvider, cacheFile: opts.embeddingCacheFile };
    // Three separate groups, so one-off setup (catalog + DEV tuning) is reported apart from scoring.
    const catalogEmb = await embedTexts(catalog.map(catalogEmbeddingText), eo);
    const devEmb = await embedTexts(dev.map((i) => i.text), eo);
    const scoreEmb = split === "DEV" ? devEmb : await embedTexts(items.map((i) => i.text), eo);
    const scoreOfVector = (vec: number[]) => {
      let best = -1, bestName = "";
      catalogEmb.vectors.forEach((cv, ci) => {
        const s = cosine(vec, cv);
        if (s > best) { best = s; bestName = catalog[ci].name; }
      });
      return { score: Math.round(best * 1e4) / 1e4, best: bestName };
    };
    const devScores = new Map(dev.map((i, idx) => [i.tenderId, scoreOfVector(devEmb.vectors[idx])]));
    const devScored = dev.filter(isScorable).map((i) => ({ score: devScores.get(i.tenderId)!.score, label: i.label as BinaryLabel }));
    const tuned = tuneThreshold(devScored);
    if (!tuned) throw new NotRunError("The DEV split has no confirmed relevant notice, so no threshold can be chosen.");
    const results = items.map((i, idx) => {
      const s = split === "DEV" ? devScores.get(i.tenderId)! : scoreOfVector(scoreEmb.vectors[idx]);
      return { ...base(i), predicted: semanticPrediction(s.score, tuned.threshold), score: s.score, detail: `Closest: ${s.best} (${s.score.toFixed(3)})` };
    });
    const scoring = costBlock(scoreEmb.usage, `${items.length} ${split} notices`);
    const setupUsage = split === "DEV" ? catalogEmb.usage : addUsage(catalogEmb.usage, devEmb.usage);
    const setupWhat = split === "DEV"
      ? `Catalog embeddings (${catalog.length} entries). One-off; not part of scoring.`
      : `Catalog embeddings (${catalog.length} entries) and DEV embeddings (${dev.length} notices) used to choose the threshold. One-off; not part of scoring the TEST notices.`;
    await save(split, v, {
      ...extra,
      threshold: tuned.threshold,
      thresholdRule: "Highest F1 on the DEV split; ties go to the lower threshold (fewer missed tenders).",
      devTuning: { n: devScored.length, f1: tuned.f1, precision: tuned.precision, recall: tuned.recall },
    }, {
      results,
      cost: {
        ...scoring,
        setup: { ...costBlock(setupUsage, split === "DEV" ? "catalog entries" : "catalog entries and DEV notices"), what: setupWhat },
      },
    }, startedAt);
  } catch (e) {
    if (!(e instanceof NotRunError)) throw e;
    await save(split, v, extra, { notRun: e.message }, startedAt);
  }
}

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Sum two embedding usages (catalog + DEV setup). */
export function addUsage(a: EmbeddingUsage, b: EmbeddingUsage): EmbeddingUsage {
  const measured =
    a.newTexts === 0 ? b.measuredInputTokens
    : b.newTexts === 0 ? a.measuredInputTokens
    : a.measuredInputTokens === null || b.measuredInputTokens === null ? null
    : a.measuredInputTokens + b.measuredInputTokens;
  return {
    requests: a.requests + b.requests,
    cachedTexts: a.cachedTexts + b.cachedTexts,
    newTexts: a.newTexts + b.newTexts,
    measuredInputTokens: measured,
    upperBoundInputTokens: a.upperBoundInputTokens + b.upperBoundInputTokens,
    upperBoundPaidEquivalentEur: a.upperBoundPaidEquivalentEur + b.upperBoundPaidEquivalentEur,
    actualEur: a.actualEur + b.actualEur,
    paidEquivalentEur: a.paidEquivalentEur + b.paidEquivalentEur,
    callDurationMs: a.callDurationMs + b.callDurationMs,
    totalEmbeddingMs: a.totalEmbeddingMs + b.totalEmbeddingMs,
  };
}

function costBlock(usage: EmbeddingUsage, what: string): CostBlock {
  return {
    actualEur: usage.actualEur,
    paidEquivalentEur: usage.upperBoundPaidEquivalentEur,
    inputTokens: usage.measuredInputTokens,
    outputTokens: 0,
    timeMs: usage.totalEmbeddingMs,
    note:
      `${usage.newTexts} new and ${usage.cachedTexts} cached embedding(s) for the ${what}. ` +
      `Paid-equivalent is an upper bound (1 token per byte, ${usage.upperBoundInputTokens} tokens) for embedding these texts once. ` +
      (usage.newTexts === 0 ? "All vectors came from the cache, so this made no calls." : usage.measuredInputTokens === null ? "The API did not report token counts." : `The API reported ${usage.measuredInputTokens} tokens for the new texts.`),
  };
}
