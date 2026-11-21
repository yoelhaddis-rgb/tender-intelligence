import type { PrismaClient } from "@/generated/prisma/client";
import { testSeedAllowed } from "./test-guard";
import type { Split } from "./dataset";
import type { MethodFamily } from "./methods";
import type { BinaryLabel, Metrics } from "./metrics";

/** Shared types and helpers of evaluation runs (no network or file access, safe for pages). */

/** A run is refused when the split has fewer confirmed (non-Unsure) labels than this. */
export const MIN_CONFIRMED_LABELS = 10;

/** Dataset name of the fake end-to-end test data (scripts/eval-seed-test.ts). Never a real result. */
export const TEST_DATASET = "e2e-test";

export class EvalRefusedError extends Error {}

export type ItemResult = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  label: string | null;
  /** Effective status at run time: SUGGESTED, CONFIRMED, CHANGED or TEXT_CHANGED. */
  reviewStatus: string;
  predicted: BinaryLabel | null;
  score?: number;
  detail: string;
  /** LLM only: the saved priority and explanation used for this prediction (frozen with the run). */
  priority?: string | null;
  explanation?: string | null;
};

export type CostBlock = {
  actualEur: number;
  paidEquivalentEur: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Time to produce the predictions (model time for AI, compute time for keyword). */
  timeMs: number;
  note: string;
};

/**
 * Cost of scoring the notices of the split. `setup` is one-off work that is NOT part of scoring,
 * e.g. the catalog and DEV embeddings the semantic method needs to choose its threshold.
 */
export type RunCost = CostBlock & { setup?: CostBlock & { what: string } };

export type RunMetrics = Metrics & { notRun?: false; incomplete?: false; cost: RunCost };
export type NotRunMetrics = { notRun: true; incomplete?: false; reason: string };
/** The method has no current prediction for some scorable notices. Never shown as a comparable number. */
export type IncompleteMetrics = {
  notRun?: false;
  incomplete: true;
  reason: string;
  missing: number;
  scorable: number;
  missingTenderIds: string[];
  cost: RunCost;
};
export type AnyRunMetrics = RunMetrics | NotRunMetrics | IncompleteMetrics;

/** True only for a run whose metrics can be compared with the other methods. */
export function isComparable(m: AnyRunMetrics): m is RunMetrics {
  return !m.notRun && !m.incomplete;
}

export type RunConfig = {
  family: MethodFamily;
  variant: string;
  name: string;
  rule: string;
  primary: boolean;
  datasetVersion: string;
  split: Split;
  snapshotId: string;
  catalogVersion: string;
  suggestionVersion: string;
  model?: string;
  promptVersion?: string;
  threshold?: number;
  thresholdRule?: string;
  devTuning?: { n: number; f1: number; precision: number | null; recall: number | null };
  testData?: boolean;
};

export type RunSummary = { id: string; config: RunConfig; metrics: AnyRunMetrics };

/** One label as it was used by a snapshot (frozen at run time). */
export type SnapshotLabel = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  sourceUrl: string | null;
  split: string;
  label: string | null;
  firstLabel: string | null;
  latestLabel: string | null;
  labelChanges: number;
  firstEnglish?: string | null;
  firstReadOriginal?: boolean | null;
  firstContentHash: string | null;
  firstLabelProvenance: string | null;
  /** Effective status at run time (TEXT_CHANGED when the text changed after labelling). */
  reviewStatus: string;
  labeler: string | null;
  note: string;
  labeledContentHash: string | null;
  contentHash: string;
  /** True when the label was used in the metrics (confirmed, not Unsure, text unchanged). */
  counted: boolean;
};

export type SnapshotConfig = {
  datasetVersion: string;
  splits: Split[];
  families: MethodFamily[];
  model: string;
  promptVersion: string;
  catalogVersion: string;
  suggestionVersion: string;
  testData: boolean;
};

export function evalTestMode(env: Record<string, string | undefined> = process.env): boolean {
  return testSeedAllowed(env).ok;
}

export function isTestDataset(version: string): boolean {
  return version === TEST_DATASET;
}

/** "v3" -> 3; null for anything that is not a real dataset version. */
export function versionNumber(version: string): number | null {
  const m = /^v(\d+)$/.exec(version);
  return m ? Number(m[1]) : null;
}

/** Highest real dataset version (v1, v2, …) in the list, or null. Test data is never picked. */
export function latestRealVersion(versions: readonly string[]): string | null {
  const real = versions.filter((v) => versionNumber(v) !== null);
  if (real.length === 0) return null;
  return real.sort((a, b) => versionNumber(b)! - versionNumber(a)!)[0];
}

/** The next version after every existing one (never reuses a version). */
export function nextDatasetVersion(existing: readonly string[]): string {
  const max = Math.max(0, ...existing.map((v) => versionNumber(v) ?? 0));
  return `v${max + 1}`;
}

/**
 * The dataset version in use: the highest real version in the database.
 * The fake test dataset is used ONLY when EVAL_TEST_MODE=1, so test runs can never appear as results.
 */
export async function currentDatasetVersion(
  db: PrismaClient,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  const rows = await db.evalLabel.groupBy({ by: ["datasetVersion"] });
  const versions = rows.map((r) => r.datasetVersion);
  if (evalTestMode(env) && versions.includes(TEST_DATASET)) return TEST_DATASET;
  return latestRealVersion(versions);
}
