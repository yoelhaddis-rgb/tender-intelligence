export const scenarios = ["Conservative", "Base", "Optimistic"] as const;

export const fields = {
  volume: { label: "Notices per week", defaults: [150, 200, 250], max: Infinity },
  relevant: { label: "Relevant notices (%)", defaults: [3, 4, 5], max: 100 },
  manual: { label: "Minutes to screen each notice", defaults: [1, 5, 15], max: Infinity },
  flagged: { label: "Sent for human review (%)", defaults: [40, 20, 12], max: 100 },
  review: { label: "Minutes to review a flagged notice", defaults: [5, 3, 1.5], max: Infinity },
  // The AI never rejects a notice: a person still glances at every notice it did not flag (FBB-115).
  glance: { label: "Seconds to glance at a non-flagged notice", defaults: [30, 30, 30], max: Infinity },
  hourly: { label: "Value of an hour (€)", defaults: [35, 53, 67], max: Infinity },
  weeks: { label: "Working weeks per year", defaults: [46, 46, 46], max: 52 },
} as const;

export type Field = keyof typeof fields;
export const fieldKeys = Object.keys(fields) as Field[];
export type Inputs = Record<Field, number>;

export function calculate(inputs: Inputs, costPerNotice: number | null) {
  const { volume, relevant, manual, flagged, review, glance, hourly, weeks } = inputs;
  const manualHours = volume * manual / 60;
  const reviewHours = volume * (flagged / 100) * review / 60;
  const glanceHours = volume * (1 - flagged / 100) * glance / 3600;
  const hoursReleased = manualHours - reviewHours - glanceHours;
  const annualValue = hoursReleased * weeks * hourly;
  const annualCost = costPerNotice === null ? null : volume * weeks * costPerNotice;
  return {
    relevantNotices: volume * relevant / 100, manualHours, reviewHours, glanceHours, hoursReleased, annualValue,
    annualCost, afterAiCost: annualCost === null ? null : annualValue - annualCost,
  };
}

export type NoticeUsage = { tenderId: string; status: string; costEur: number; paidEquivalentEur?: number | null };

// Each tender counts once. Retries and repeat analyses still contribute their full cost.
export function measuredUnitCost(rows: NoticeUsage[]) {
  if (!rows.some(row => row.status === "SETTLED") || rows.some(row => row.status !== "SETTLED" && row.status !== "FAILED_NO_CHARGE")) return null;
  return rows.reduce((sum, row) => sum + row.costEur, 0) / new Set(rows.map(row => row.tenderId)).size;
}

/**
 * What the same logged tokens would cost per notice on the paid tier. This is a calculation, not money paid.
 * Null when the sample is incomplete or a settled call has no paid-tier equivalent recorded.
 */
export function measuredPaidEquivalentUnitCost(rows: NoticeUsage[]) {
  if (measuredUnitCost(rows) === null) return null;
  const settled = rows.filter(row => row.status === "SETTLED");
  if (settled.some(row => row.paidEquivalentEur == null)) return null;
  return settled.reduce((sum, row) => sum + (row.paidEquivalentEur ?? 0), 0) / new Set(rows.map(row => row.tenderId)).size;
}
