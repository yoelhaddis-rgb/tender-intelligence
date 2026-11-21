import "server-only";
import { englishFor, pinnedEnglish, englishDigest, type English } from "@/lib/translation/english";
import { db } from "@/lib/db/client";
import { isConfirmed } from "./metrics";
import { buildErrorRows, inVariantOrder, type ErrorRow, type RunView } from "./report";
import {
  currentDatasetVersion, isTestDataset,
  type AnyRunMetrics, type ItemResult, type RunConfig, type SnapshotConfig, type SnapshotLabel,
} from "./run-types";
import { scoringLabel, isTextChanged, type RevealedSuggestion } from "./schema";
import type { SuggestionEvidence } from "./suggest";

export type Progress = {
  edited: Record<"DEV" | "TEST", number>;
  total: number;
  labelled: number;
  scorable: number;
  unsure: number;
  /** Saved labels whose notice text changed afterwards; they need a new check and do not count. */
  textChanged: number;
  perSplit: Record<"DEV" | "TEST", { total: number; labelled: number; scorable: number }>;
};

export type LabelItem = {
  english: English | null;
  englishDigest: string | null;
  readOnlyReason: string | null;
  contentHash: string;
  revision: number;
  tenderId: string;
  datasetVersion: string;
  publicationNumber: string;
  title: string;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  text: string;
  sourceUrl: string | null;
  synthetic: boolean;
  split: string;
  /**
   * The assistant suggestion. null until the person saved a first label for this notice
   * (blind first label): it is not even sent to the browser before that.
   */
  suggestion: RevealedSuggestion | null;
  label: string | null;
  firstLabel: string | null;
  labeler: string | null;
  note: string;
  reviewStatus: string;
  labeledAt: string | null;
  /** The notice text changed after it was labelled: please check again. */
  textChanged: boolean;
};

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

type ProgressRow = { labelChanges: number; split: string; label: string | null; reviewStatus: string; textChanged: boolean };

function progressOf(rows: ProgressRow[]): Progress {
  const perSplit = { DEV: { total: 0, labelled: 0, scorable: 0 }, TEST: { total: 0, labelled: 0, scorable: 0 } };
  const edited = { DEV: 0, TEST: 0 };
  let labelled = 0, scorable = 0, unsure = 0, textChanged = 0;
  for (const r of rows) {
    const split = r.split === "DEV" ? "DEV" : "TEST";
    if (r.labelChanges > 0) edited[split]++;
    const s = perSplit[split];
    s.total++;
    if (r.textChanged) {
      textChanged++;
      continue;
    }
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
  return { total: rows.length, labelled, scorable, unsure, textChanged, perSplit, edited };
}

async function datasetRows(version: string) {
  const rows = await db.evalLabel.findMany({
    where: { datasetVersion: version },
    include: { tender: { include: { translations: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.filter((r) => isTestDataset(version) || r.tender.dataCategory === "REAL_PUBLIC");
}

function progressRows(rows: Awaited<ReturnType<typeof datasetRows>>): ProgressRow[] {
  return rows.map((r) => ({ labelChanges: r.labelChanges, split: r.split, label: scoringLabel(r, r.tender.contentHash), reviewStatus: r.reviewStatus, textChanged: isTextChanged(r, r.tender.contentHash) }));
}

/**
 * Data for the labelling page. On purpose this contains NO machine prediction (no LLM priority, no keyword
 * result), and the assistant suggestion only for notices the person has already labelled once (blind first label).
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
    progress: progressOf(progressRows(rows)),
    items: rows.map((r) => {
      const revealed = r.firstLabelProvenance === "BLIND" && r.firstContentHash === r.tender.contentHash;
      const english = r.firstLabel || r.label
        ? (revealed ? pinnedEnglish(r.firstEnglish) : null)
        : englishFor(r.tender);
      return {
        english, englishDigest: englishDigest(english),
        readOnlyReason: r.firstLabelProvenance === "LEGACY_NOT_BLIND"
          ? "The original decision has no verified blind label. Use a new dataset version."
          : isTextChanged(r, r.tender.contentHash) ? "The notice changed. Restore the archived text or label a new dataset version." : null,
        contentHash: r.tender.contentHash, revision: r.revision,
        tenderId: r.tenderId,
        datasetVersion: r.datasetVersion,
        publicationNumber: r.tender.sourceId,
        title: r.tender.title,
        buyerName: r.tender.buyerName,
        buyerCountry: r.tender.buyerCountry,
        cpvCodes: parseJson<string[]>(r.tender.cpvCodes, []),
        text: r.tender.description.trim() ? r.tender.description : r.tender.analysisText,
        sourceUrl: r.tender.sourceUrl,
        synthetic: r.tender.dataCategory !== "REAL_PUBLIC",
        split: r.split,
        suggestion: revealed
          ? { suggestedLabel: r.suggestedLabel, rationale: r.rationale, evidence: parseJson<SuggestionEvidence[]>(r.evidence, []) }
          : null,
        label: r.label,
        firstLabel: r.firstLabel,
        labeler: r.labeler,
        note: r.note,
        reviewStatus: r.reviewStatus,
        labeledAt: r.labeledAt?.toISOString() ?? null,
        textChanged: isTextChanged(r, r.tender.contentHash),
      };
    }),
  };
}

export type SnapshotView = {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  config: SnapshotConfig;
  /** Labels frozen in the snapshot that were used in the metrics. */
  countedLabels: Record<"DEV" | "TEST", number>;
  edited: Record<"DEV" | "TEST", number>;
  edits: number;
};

export type EvaluationData = {
  datasetVersion: string | null;
  testData: boolean;
  /** Live labelling progress (current labels, not the snapshot). */
  progress: Progress;
  /** The latest COMPLETE snapshot of the dataset, or null. */
  snapshot: SnapshotView | null;
  /** Runs of that snapshot, one per variant, in VARIANTS order. */
  test: RunView[];
  dev: RunView[];
  errors: ErrorRow[];
};

export async function getEvaluationData(): Promise<EvaluationData> {
  const version = await currentDatasetVersion(db);
  if (!version) {
    return { datasetVersion: null, testData: false, progress: progressOf([]), snapshot: null, test: [], dev: [], errors: [] };
  }
  const rows = await datasetRows(version);
  const progress = progressOf(progressRows(rows));
  const snap = await db.evalSnapshot.findFirst({
    where: { datasetVersion: version, status: "COMPLETE" },
    orderBy: { startedAt: "desc" },
    include: { runs: true },
  });
  if (!snap) return { datasetVersion: version, testData: isTestDataset(version), progress, snapshot: null, test: [], dev: [], errors: [] };

  const runs: RunView[] = snap.runs.map((r) => ({
    id: r.id,
    startedAt: r.startedAt,
    config: parseJson<RunConfig>(r.config, {} as RunConfig),
    metrics: parseJson<AnyRunMetrics>(r.metrics, { notRun: true, reason: "Saved metrics could not be read." }),
    results: parseJson<ItemResult[]>(r.results, []),
  }));
  const labels = parseJson<SnapshotLabel[]>(snap.labels, []);
  function countsBySplit(selected: SnapshotLabel[]) {
    return { DEV: selected.filter(l => l.split === "DEV").length, TEST: selected.filter(l => l.split === "TEST").length };
  }
  const test = inVariantOrder(runs.filter((r) => r.config.split === "TEST"));
  const dev = inVariantOrder(runs.filter((r) => r.config.split === "DEV"));
  return {
    datasetVersion: version,
    testData: isTestDataset(version),
    progress,
    snapshot: {
      id: snap.id, startedAt: snap.startedAt, finishedAt: snap.finishedAt,
      config: parseJson<SnapshotConfig>(snap.config, {} as SnapshotConfig),
      countedLabels: countsBySplit(labels.filter(l => l.counted)),
      edited: countsBySplit(labels.filter(l => l.labelChanges > 0)),
      edits: labels.reduce((sum, l) => sum + l.labelChanges, 0),
    },
    test,
    dev,
    errors: buildErrorRows(labels, test),
  };
}

export type { ErrorRow, RunView };
