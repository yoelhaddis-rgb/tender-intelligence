import { z } from "zod";
import { BRANDS } from "@/lib/catalog/schema";

export const PRIORITIES = ["HIGH", "MEDIUM", "LOW", "INSUFFICIENT_INFO"] as const;
export const OPPORTUNITY_TYPES = ["DIRECT", "INDIRECT", "NONE", "UNKNOWN"] as const;
export const SUMMARY_MAX_CHARS = 600;

export type Priority = (typeof PRIORITIES)[number];
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

/** One link between the tender and a catalog capability, with a quote as evidence. */
export const MatchSchema = z.object({
  capabilityId: z.string().min(1).describe("id of the capability from the reference list"),
  capability: z.string().min(1).describe("name of the capability"),
  brand: z.enum(BRANDS),
  reason: z.string().min(1).describe("why this capability fits, in plain English"),
  evidenceQuote: z
    .string()
    .min(1)
    .describe("exact text copied word for word from the tender text, no changes"),
  requirementRef: z
    .string()
    .optional()
    .describe("lot number, section or item number in the tender, if any"),
});

/**
 * Structured output the model must return. There are no numeric confidence fields on purpose:
 * the model is not calibrated, so we ask for reasons, quotes and open questions instead.
 */
export const AnalysisOutputSchema = z.object({
  summary: z.string().min(1).max(SUMMARY_MAX_CHARS).describe("short summary of the tender, max 600 characters"),
  priority: z.enum(PRIORITIES),
  opportunityType: z.enum(OPPORTUNITY_TYPES),
  suggestedBrand: z.enum(BRANDS).nullable(),
  matches: z.array(MatchSchema),
  missingInformation: z.array(z.string()),
  riskFactors: z.array(z.string()),
  reasonsMightBeIrrelevant: z.array(z.string()),
  explanation: z.string().min(1).describe("plain English explanation for a sales engineer"),
  recommendedAction: z.string().min(1),
});

export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;
export type Match = z.infer<typeof MatchSchema>;

/** Full JSON Schema of the output (draft 2020-12), e.g. for an API or documentation. */
export const ANALYSIS_OUTPUT_JSON_SCHEMA = z.toJSONSchema(AnalysisOutputSchema) as Record<string, unknown>;

/**
 * Keywords that Gemini's `responseJsonSchema` accepts (from the @google/genai 3.6.1 type docs).
 * Other keywords (for example maxLength, $schema) are removed; zod still checks them afterwards.
 */
const PROVIDER_SCHEMA_KEYS = new Set([
  "$id", "$defs", "$ref", "$anchor", "type", "format", "title", "description", "enum",
  "items", "prefixItems", "minItems", "maxItems", "minimum", "maximum", "anyOf", "oneOf",
  "properties", "additionalProperties", "required", "propertyOrdering",
]);

function stripUnsupported(node: unknown, parentKey?: string): unknown {
  if (Array.isArray(node)) return node.map((n) => stripUnsupported(n));
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    // Inside "properties" the keys are field names, not schema keywords.
    if (parentKey !== "properties" && !PROVIDER_SCHEMA_KEYS.has(key)) continue;
    out[key] = stripUnsupported(value, key);
  }
  return out;
}

/** JSON Schema limited to the keywords that model providers accept for structured output. */
export const PROVIDER_JSON_SCHEMA = stripUnsupported(ANALYSIS_OUTPUT_JSON_SCHEMA) as Record<string, unknown>;

export type ParseResult =
  | { ok: true; data: AnalysisOutput }
  | { ok: false; error: string };

/** Parse raw model text (JSON, maybe wrapped in a code fence) and validate it against the schema. */
export function parseAnalysisOutput(rawText: string): ParseResult {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch (e) {
    return { ok: false, error: `Output is not valid JSON: ${(e as Error).message}` };
  }
  const result = AnalysisOutputSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 10)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    return { ok: false, error: `Output does not match the schema: ${issues}` };
  }
  const { summary, explanation, reasonsMightBeIrrelevant, matches } = result.data;
  const reasoning = [summary, explanation, ...reasonsMightBeIrrelevant, ...matches.map(m => m.reason)];
  const confidence = /\b\d{1,3}\s*%\s*(?:confiden|sure|certain|probab|likel)|\bconfidence (?:score|level)\b/i;
  if (reasoning.some(text => confidence.test(text))) {
    return { ok: false, error: "Give reasons for the assessment without a confidence score." };
  }
  return { ok: true, data: result.data };
}
