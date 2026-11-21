/**
 * Evaluation metrics (pure functions, no database).
 *
 * "Positive" means WORTH_REVIEWING. Only human-confirmed labels count (reviewStatus CONFIRMED or CHANGED).
 * UNSURE labels are left out and counted separately. Every ratio returns null with a reason when its
 * denominator is 0, so the UI can never show a made-up number.
 */

export const BINARY_LABELS = ["WORTH_REVIEWING", "NOT_RELEVANT"] as const;
export const HUMAN_LABELS = ["WORTH_REVIEWING", "NOT_RELEVANT", "UNSURE"] as const;
export const CONFIRMED_STATUSES = ["CONFIRMED", "CHANGED"] as const;
/**
 * Effective status of a saved label whose notice text changed after it was labelled
 * (EvalLabel.labeledContentHash differs from Tender.contentHash). It never counts until a person checks it again.
 */
export const TEXT_CHANGED = "TEXT_CHANGED";

export type BinaryLabel = (typeof BINARY_LABELS)[number];
export type HumanLabel = (typeof HUMAN_LABELS)[number];

export type ScoredItem = {
  tenderId: string;
  /** Human label; null when not labelled yet. */
  label: string | null;
  /** "SUGGESTED" | "CONFIRMED" | "CHANGED" | "TEXT_CHANGED". Only CONFIRMED and CHANGED count. */
  reviewStatus: string;
  /** Method prediction; null when the method has no prediction for this item (for example not analysed). */
  predicted: BinaryLabel | null;
};

export type Interval = { low: number; high: number };

export type Ratio = {
  /** null when the denominator is 0. */
  value: number | null;
  numerator: number;
  denominator: number;
  /** Wilson 95% interval; null when the denominator is 0. */
  ci95: Interval | null;
  /** Plain-English reason when value is null. */
  reason?: string;
};

export type Metrics = {
  tp: number;
  tn: number;
  fp: number;
  fn: number;
  /** Items that were scored (confirmed binary label and a prediction). */
  n: number;
  /** Confirmed UNSURE labels, left out of every number. */
  excludedUnsure: number;
  /** Items without a confirmed human label yet. */
  excludedUnconfirmed: number;
  /** Items whose notice text changed after labelling; they need a new check first. */
  excludedTextChanged: number;
  /** Items with a confirmed label but no prediction from this method. */
  excludedNoPrediction: number;
  precision: Ratio;
  recall: Ratio;
  f1: { value: number | null; reason?: string };
  /** Relevant tenders according to the human labels (tp + fn). */
  relevantTotal: number;
  /** "Tenders a person must read": predicted WORTH_REVIEWING (tp + fp) out of n. */
  mustRead: Ratio;
  /** "Missed relevant tenders": the false negatives. */
  missedTenderIds: string[];
  falsePositiveTenderIds: string[];
};

export function isConfirmed(reviewStatus: string): boolean {
  return (CONFIRMED_STATUSES as readonly string[]).includes(reviewStatus);
}

function isBinary(label: string | null): label is BinaryLabel {
  return label === "WORTH_REVIEWING" || label === "NOT_RELEVANT";
}

/**
 * Wilson score interval for a proportion (successes out of n). Better than the normal approximation
 * for small samples and for proportions near 0 or 1. Returns null for n = 0.
 */
export function wilsonInterval(successes: number, n: number, z = 1.96): Interval | null {
  if (!Number.isInteger(successes) || !Number.isInteger(n) || n < 0 || successes < 0 || successes > n) {
    throw new Error(`Invalid Wilson input: ${successes} of ${n}`);
  }
  if (n === 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

export function ratio(numerator: number, denominator: number, reasonIfEmpty: string): Ratio {
  if (denominator === 0) return { value: null, numerator, denominator, ci95: null, reason: reasonIfEmpty };
  return { value: numerator / denominator, numerator, denominator, ci95: wilsonInterval(numerator, denominator) };
}

export function computeMetrics(items: readonly ScoredItem[]): Metrics {
  let tp = 0, tn = 0, fp = 0, fn = 0;
  let excludedUnsure = 0, excludedUnconfirmed = 0, excludedNoPrediction = 0, excludedTextChanged = 0;
  const missedTenderIds: string[] = [];
  const falsePositiveTenderIds: string[] = [];

  for (const item of items) {
    if (item.reviewStatus === TEXT_CHANGED) {
      excludedTextChanged++;
      continue;
    }
    if (!isConfirmed(item.reviewStatus) || item.label === null) {
      excludedUnconfirmed++;
      continue;
    }
    if (item.label === "UNSURE") {
      excludedUnsure++;
      continue;
    }
    if (!isBinary(item.label)) {
      excludedUnconfirmed++;
      continue;
    }
    if (item.predicted === null) {
      excludedNoPrediction++;
      continue;
    }
    const actualPos = item.label === "WORTH_REVIEWING";
    const predPos = item.predicted === "WORTH_REVIEWING";
    if (actualPos && predPos) tp++;
    else if (!actualPos && !predPos) tn++;
    else if (!actualPos && predPos) {
      fp++;
      falsePositiveTenderIds.push(item.tenderId);
    } else {
      fn++;
      missedTenderIds.push(item.tenderId);
    }
  }

  const n = tp + tn + fp + fn;
  const precision = ratio(tp, tp + fp, "Not defined: the method flagged no tender as worth reviewing.");
  const recall = ratio(tp, tp + fn, "Not defined: the labels contain no relevant tender.");
  const f1Denominator = 2 * tp + fp + fn;
  const f1 =
    f1Denominator === 0
      ? { value: null, reason: "Not defined: no relevant tender in the labels and none flagged." }
      : { value: (2 * tp) / f1Denominator };
  const mustRead = ratio(tp + fp, n, "Not defined: no scored tenders.");

  return {
    tp, tn, fp, fn, n,
    excludedUnsure, excludedUnconfirmed, excludedNoPrediction, excludedTextChanged,
    precision, recall, f1,
    relevantTotal: tp + fn,
    mustRead,
    missedTenderIds,
    falsePositiveTenderIds,
  };
}

/** True when the item has a confirmed binary label, so a method MUST have a prediction for it. */
export function isScorable(i: Pick<ScoredItem, "label" | "reviewStatus">): boolean {
  return isConfirmed(i.reviewStatus) && isBinary(i.label);
}

/** Count of confirmed binary labels (the ones that can be scored). */
export function countScorableLabels(items: readonly Pick<ScoredItem, "label" | "reviewStatus">[]): number {
  return items.filter((i) => isConfirmed(i.reviewStatus) && isBinary(i.label)).length;
}

/**
 * Pick a score threshold on the DEV split: the one with the highest F1. Ties go to the LOWER threshold
 * (more tenders flagged, better recall), because a missed opportunity costs more than an extra read.
 * Candidates are the observed scores, so the rule is easy to reproduce by hand.
 */
export function tuneThreshold(
  scored: readonly { score: number; label: BinaryLabel }[],
): { threshold: number; f1: number; precision: number | null; recall: number | null } | null {
  const positives = scored.filter((s) => s.label === "WORTH_REVIEWING").length;
  if (scored.length === 0 || positives === 0) return null;
  const candidates = [...new Set(scored.map((s) => s.score))].sort((a, b) => a - b);
  let best: { threshold: number; f1: number; precision: number | null; recall: number | null } | null = null;
  for (const t of candidates) {
    let tp = 0, fp = 0, fn = 0;
    for (const s of scored) {
      const pred = s.score >= t;
      const pos = s.label === "WORTH_REVIEWING";
      if (pred && pos) tp++;
      else if (pred && !pos) fp++;
      else if (!pred && pos) fn++;
    }
    const f1 = (2 * tp) / (2 * tp + fp + fn);
    if (!best || f1 > best.f1 + 1e-12) {
      best = { threshold: t, f1, precision: tp + fp ? tp / (tp + fp) : null, recall: tp / (tp + fn) };
    }
  }
  return best;
}
