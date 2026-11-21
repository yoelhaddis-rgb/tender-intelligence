import { z } from "zod";

/** Shared types and small pure helpers for tenders. No database code here. */

export const PRIORITIES = ["HIGH", "MEDIUM", "LOW", "INSUFFICIENT_INFO"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const OPPORTUNITY_TYPES = ["DIRECT", "INDIRECT", "NONE", "UNKNOWN"] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const BRANDS = ["Wilo Martin", "Wilo Steinhardt"] as const;
export type Brand = (typeof BRANDS)[number];

export const DECISIONS = ["POTENTIALLY_RELEVANT", "NEEDS_INVESTIGATION", "NOT_RELEVANT"] as const;
export type DecisionValue = (typeof DECISIONS)[number];

export const DECISION_LABELS: Record<DecisionValue, string> = {
  POTENTIALLY_RELEVANT: "Potentially relevant",
  NEEDS_INVESTIGATION: "Needs investigation",
  NOT_RELEVANT: "Not relevant",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  INSUFFICIENT_INFO: "Not enough info",
};

/** Lower number = shown first. Tenders without an analysis come last. */
export const PRIORITY_ORDER: Record<Priority, number> = {
  HIGH: 0,
  MEDIUM: 1,
  INSUFFICIENT_INFO: 2,
  LOW: 3,
};

export const OPPORTUNITY_LABELS: Record<OpportunityType, string> = {
  DIRECT: "Direct opportunity",
  INDIRECT: "Indirect: via contractor",
  NONE: "No clear opportunity",
  UNKNOWN: "Opportunity unclear",
};

export const SOURCE_LABELS: Record<string, string> = {
  TED: "TED (public notices)",
  UPLOAD: "Upload",
  SYNTHETIC: "Synthetic examples",
};

export const COUNTRY_NAMES: Record<string, string> = {
  DE: "Germany",
  NL: "Netherlands",
  AT: "Austria",
  BE: "Belgium",
  CH: "Switzerland",
  LU: "Luxembourg",
};

export function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && (PRIORITIES as readonly string[]).includes(value);
}

export function isDecisionValue(value: unknown): value is DecisionValue {
  return typeof value === "string" && (DECISIONS as readonly string[]).includes(value);
}

/** Structured output of one analysis (the shape stored in Analysis.output). */
export const assessmentSchema = z.object({
  evidenceWarning: z.string().optional(),
  summary: z.string(),
  priority: z.enum(PRIORITIES),
  opportunityType: z.enum(OPPORTUNITY_TYPES),
  suggestedBrand: z.enum(BRANDS).nullable(),
  matches: z.array(
    z.object({
      capability: z.string(),
      brand: z.string(),
      reason: z.string(),
      evidenceQuote: z.string(),
      evidenceVerified: z.boolean(),
    }),
  ),
  missingInformation: z.array(z.string()),
  riskFactors: z.array(z.string()),
  explanation: z.string(),
  recommendedAction: z.string(),
});

export type AssessmentOutput = z.infer<typeof assessmentSchema>;
export type AssessmentMatch = AssessmentOutput["matches"][number];

/** Parse the stored JSON. Returns null when it is missing or does not fit the shape. */
export function parseAssessment(json: string): AssessmentOutput | null {
  try {
    const result = assessmentSchema.safeParse(JSON.parse(json));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Only http(s) links are allowed as external source links. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Parse a stored JSON array of strings (CPV codes). Never throws. */
export function parseStringArray(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}
