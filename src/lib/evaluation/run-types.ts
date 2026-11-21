import type { PrismaClient } from "@/generated/prisma/client";
import { DATASET_VERSION, type Split } from "./dataset";
import type { MethodFamily } from "./methods";
import type { BinaryLabel, Metrics } from "./metrics";

/** Shared types and helpers of evaluation runs (no network or file access, safe for pages). */

/** A run is refused when the split has fewer confirmed (non-Unsure) labels than this. */
export const MIN_CONFIRMED_LABELS = 10;

export class EvalRefusedError extends Error {}

export type ItemResult = {
  tenderId: string;
  publicationNumber: string;
  title: string;
  label: string | null;
  reviewStatus: string;
  predicted: BinaryLabel | null;
  score?: number;
  detail: string;
};

export type RunCost = {
  actualEur: number;
  paidEquivalentEur: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Time to produce the predictions for this split (model time for AI, compute time for keyword). */
  timeMs: number;
  note: string;
};

export type RunMetrics = Metrics & { notRun?: false; cost: RunCost };
export type NotRunMetrics = { notRun: true; reason: string };

export type RunConfig = {
  family: MethodFamily;
  variant: string;
  name: string;
  rule: string;
  primary: boolean;
  datasetVersion: string;
  split: Split;
  catalogVersion: string;
  suggestionVersion: string;
  model?: string;
  promptVersion?: string;
  threshold?: number;
  thresholdRule?: string;
  devTuning?: { n: number; f1: number; precision: number | null; recall: number | null };
  testData?: boolean;
};

export type RunSummary = { id: string; config: RunConfig; metrics: RunMetrics | NotRunMetrics };

/** The dataset version in use: "v1" when present, otherwise the most recent one. */
export async function currentDatasetVersion(db: PrismaClient): Promise<string | null> {
  const rows = await db.evalLabel.groupBy({ by: ["datasetVersion"], _max: { createdAt: true } });
  if (rows.length === 0) return null;
  if (rows.some((r) => r.datasetVersion === DATASET_VERSION)) return DATASET_VERSION;
  return rows.sort((a, b) => (b._max.createdAt?.getTime() ?? 0) - (a._max.createdAt?.getTime() ?? 0))[0].datasetVersion;
}

export function isTestDataset(version: string): boolean {
  return version !== DATASET_VERSION;
}

