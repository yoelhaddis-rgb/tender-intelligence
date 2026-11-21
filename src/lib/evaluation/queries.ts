import "server-only";
import { getAiConfig } from "@/lib/ai/config";
import { PROMPT_VERSION } from "@/lib/ai/prompt";
import { db } from "@/lib/db/client";
import { DATASET_VERSION } from "./dataset";
import { isConfirmed } from "./metrics";
import { VARIANTS } from "./methods";
import { currentDatasetVersion, isTestDataset, type ItemResult, type NotRunMetrics, type RunConfig, type RunMetrics } from "./run-types";
import type { SuggestionEvidence } from "./suggest";

export type Progress = {
  total: number;
  labelled: number;
  scorable: number;
  unsure: number;
  perSplit: Record<"DEV" | "TEST", { total: number; labelled: number; scorable: number }>;
};

export type LabelItem = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  text: string;
  sourceUrl: string | null;
  synthetic: boolean;
  split: string;
  suggestedLabel: string | null;
  rationale: string;
  evidence: SuggestionEvidence[];
  label: string | null;
  labeler: string | null;
  note: string;
  reviewStatus: string;
  labeledAt: string | null;
};

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function progressOf(rows: { split: string; label: string | null; reviewStatus: string }[]): Progress {
  const perSplit = { DEV: { total: 0, labelled: 0, scorable: 0 }, TEST: { total: 0, labelled: 0, scorable: 0 } };
  let labelled = 0, scorable = 0, unsure = 0;
  for (const r of rows) {
    const s = perSplit[r.split === "DEV" ? "DEV" : "TEST"];
    s.total++;
    const done = r.label !== null && isConfirmed(r.reviewStatus);
    if (done) {
      labelled++;
      s.labelled++;
      if (r.label === "UNSURE") unsure++;
      else {
        scorable++;
        s.scorable++;
      }
    }
  }
  return { total: rows.length, labelled, scorable, unsure, perSplit };
}

async function datasetRows(version: string) {
  const rows = await db.evalLabel.findMany({
    where: { datasetVersion: version },
    include: { tender: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.filter((r) => isTestDataset(version) || r.tender.dataCategory === "REAL_PUBLIC");
}

/**
 * Data for the labelling page. On purpose this contains NO machine prediction (no LLM priority,
 * no keyword result), so the person is not anchored by the method under test.
 */
export async function getLabelingData(): Promise<{ datasetVersion: string | null; testData: boolean; items: LabelItem[]; progress: Progress }> {
  const version = await currentDatasetVersion(db);
  if (!version) return { datasetVersion: null, testData: false, items: [], progress: progressOf([]) };
  const rows = await datasetRows(version);
  // Stable order: by split, then publication number.
  rows.sort((a, b) => a.split.localeCompare(b.split) || a.tender.sourceId.localeCompare(b.tender.sourceId));
  return {
    datasetVersion: version,
    testData: isTestDataset(version),
    progress: progressOf(rows),
    items: rows.map((r) => ({
      tenderId: r.tenderId,
      publicationNumber: r.tender.sourceId,
      title: r.tender.title,
      buyerName: r.tender.buyerName,
      buyerCountry: r.tender.buyerCountry,
      cpvCodes: parseJson<string[]>(r.tender.cpvCodes, []),
      text: r.tender.description.trim() ? r.tender.description : r.tender.analysisText,
      sourceUrl: r.tender.sourceUrl,
      synthetic: r.tender.dataCategory !== "REAL_PUBLIC",
      split: r.split,
      suggestedLabel: r.suggestedLabel,
      rationale: r.rationale,
      evidence: parseJson<SuggestionEvidence[]>(r.evidence, []),
      label: r.label,
      labeler: r.labeler,
      note: r.note,
      reviewStatus: r.reviewStatus,
      labeledAt: r.labeledAt?.toISOString() ?? null,
    })),
  };
}

export type RunView = {
  id: string;
  startedAt: Date;
  config: RunConfig;
  metrics: RunMetrics | NotRunMetrics;
  results: ItemResult[];
};

export type ErrorRow = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  sourceUrl: string | null;
  label: string;
  note: string;
  labeler: string | null;
  predictions: { key: string; predicted: string | null; wrong: boolean }[];
  llmExplanation: string | null;
  llmPriority: string | null;
};

export type EvaluationData = {
  datasetVersion: string | null;
  testData: boolean;
  progress: Progress;
  /** Latest run per variant, in VARIANTS order. */
  test: RunView[];
  dev: RunView[];
  errors: ErrorRow[];
};

function latestPerVariant(runs: RunView[]): RunView[] {
  const out: RunView[] = [];
  for (const v of VARIANTS) {
    const hit = runs.find((r) => r.config.family === v.family && r.config.variant === v.variant);
    if (hit) out.push(hit);
  }
  return out;
}

export async function getEvaluationData(): Promise<EvaluationData> {
  const version = await currentDatasetVersion(db);
  const empty = { DEV: { total: 0, labelled: 0, scorable: 0 }, TEST: { total: 0, labelled: 0, scorable: 0 } };
  if (!version) {
    return { datasetVersion: null, testData: false, progress: { total: 0, labelled: 0, scorable: 0, unsure: 0, perSplit: empty }, test: [], dev: [], errors: [] };
  }
  const rows = await datasetRows(version);
  const runsRaw = await db.evalRun.findMany({ where: { datasetVersion: version }, orderBy: { startedAt: "desc" } });
  const runs: RunView[] = runsRaw.map((r) => ({
    id: r.id,
    startedAt: r.startedAt,
    config: parseJson<RunConfig>(r.config, {} as RunConfig),
    metrics: parseJson<RunMetrics | NotRunMetrics>(r.metrics, { notRun: true, reason: "Saved metrics could not be read." }),
    results: parseJson<ItemResult[]>(r.results, []),
  }));
  const test = latestPerVariant(runs.filter((r) => r.config.split === "TEST"));
  const dev = latestPerVariant(runs.filter((r) => r.config.split === "DEV"));

  // Error analysis: every notice that at least one method got wrong on TEST.
  const ran = test.filter((r) => !r.metrics.notRun);
  const wrongIds = new Set<string>();
  for (const r of ran) {
    const m = r.metrics as RunMetrics;
    m.missedTenderIds.forEach((id) => wrongIds.add(id));
    m.falsePositiveTenderIds.forEach((id) => wrongIds.add(id));
  }
  const byId = new Map(rows.map((r) => [r.tenderId, r]));
  const model = getAiConfig().model;
  const analyses = wrongIds.size
    ? await db.analysis.findMany({
        where: { tenderId: { in: [...wrongIds] }, method: "LLM", model, promptVersion: PROMPT_VERSION, status: "OK" },
        select: { tenderId: true, priority: true, output: true, sourceHash: true },
      })
    : [];
  const analysisById = new Map(
    analyses.filter((a) => a.sourceHash === byId.get(a.tenderId)?.tender.contentHash).map((a) => [a.tenderId, a]),
  );
  const errors: ErrorRow[] = [...wrongIds].flatMap((id) => {
    const row = byId.get(id);
    if (!row || !row.label) return [];
    const a = analysisById.get(id);
    return [{
      tenderId: id,
      publicationNumber: row.tender.sourceId,
      title: row.tender.title,
      sourceUrl: row.tender.sourceUrl,
      label: row.label,
      note: row.note,
      labeler: row.labeler,
      predictions: ran.map((r) => {
        const item = r.results.find((x) => x.tenderId === id);
        const predicted = item?.predicted ?? null;
        return { key: `${r.config.family}:${r.config.variant}`, predicted, wrong: predicted !== null && predicted !== row.label };
      }),
      llmExplanation: a ? (parseJson<{ explanation?: string }>(a.output, {}).explanation ?? null) : null,
      llmPriority: a?.priority ?? null,
    }];
  });
  errors.sort((x, y) => (x.label === y.label ? x.title.localeCompare(y.title) : x.label === "WORTH_REVIEWING" ? -1 : 1));

  return { datasetVersion: version, testData: isTestDataset(version), progress: progressOf(rows), test, dev, errors };
}

export { DATASET_VERSION };
