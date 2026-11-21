import { z } from "zod";

/**
 * Builds the TED "expert search" query from a typed, validated scope.
 * Every value is checked against a whitelist or a strict pattern first, so nothing a user types
 * can end up as extra query syntax. See docs/ted-api.md for the verified query syntax.
 */

/** ISO 3166-1 alpha-3 codes of countries that publish on TED (EU, EEA, Switzerland). */
export const ALLOWED_COUNTRIES = [
  "AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL", "ITA",
  "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE", "ISL", "LIE", "NOR", "CHE",
] as const;

/** Notice types we know about. The first five are "competition" notices (the tender is still open). */
export const COMPETITION_NOTICE_TYPES = ["cn-standard", "cn-social", "cn-desg", "pin-cfc-standard", "pin-cfc-social"] as const;
export const ALLOWED_NOTICE_TYPES = [
  ...COMPETITION_NOTICE_TYPES,
  "pin-only",
  "pin-rtl",
  "can-standard",
  "can-modif",
  "veat",
] as const;

export const DEFAULT_COUNTRIES = ["DEU", "NLD", "AUT", "BEL", "CHE", "LUX"] as const;
export const DEFAULT_CPV_PREFIXES = ["45232", "45252", "42122", "904", "4524"] as const;
export const DEFAULT_DAYS_BACK = 180;
export const DEFAULT_MAX_RESULTS = 60;
/** Hard cap for one import, whatever the caller asks for. */
export const MAX_RESULTS_HARD_CAP = 500;

/** Plain names for the CPV families shown in the import form. */
export const CPV_FAMILY_OPTIONS = [
  { prefix: "45232", label: "Sewer works" },
  { prefix: "45252", label: "Wastewater treatment plant works" },
  { prefix: "42122", label: "Pumps" },
  { prefix: "904", label: "Sewage & refuse services" },
  { prefix: "4524", label: "Hydraulic / flood protection works" },
] as const;

export const COUNTRY_OPTIONS = [
  { code: "DEU", label: "Germany" },
  { code: "NLD", label: "Netherlands" },
  { code: "AUT", label: "Austria" },
  { code: "BEL", label: "Belgium" },
  { code: "CHE", label: "Switzerland" },
  { code: "LUX", label: "Luxembourg" },
] as const;

const dateString = z
  .string()
  .regex(/^\d{8}$/, "Dates must look like YYYYMMDD.")
  .refine((value) => {
    const y = Number(value.slice(0, 4));
    const m = Number(value.slice(4, 6));
    const d = Number(value.slice(6, 8));
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }, "That date does not exist.");

const unique = <T extends string>(values: T[]): T[] => [...new Set(values)];

export const scopeSchema = z
  .object({
    countries: z
      .array(z.string().refine((c) => (ALLOWED_COUNTRIES as readonly string[]).includes(c), "Unknown country code."))
      .min(1, "Pick at least one country.")
      .max(ALLOWED_COUNTRIES.length)
      .default([...DEFAULT_COUNTRIES]),
    cpvPrefixes: z
      .array(z.string().regex(/^\d{2,8}$/, "A CPV prefix has 2 to 8 digits."))
      .min(1, "Pick at least one CPV family.")
      .max(20)
      .default([...DEFAULT_CPV_PREFIXES]),
    /** Relative window: notices published in the last N days. Ignored when from/to is given. */
    daysBack: z.number().int().min(1).max(365).optional(),
    /** Absolute window, YYYYMMDD. */
    from: dateString.optional(),
    to: dateString.optional(),
    noticeTypes: z
      .array(z.string().refine((t) => (ALLOWED_NOTICE_TYPES as readonly string[]).includes(t), "Unknown notice type."))
      .min(1, "Pick at least one notice type.")
      .default([...COMPETITION_NOTICE_TYPES]),
    maxResults: z.number().int().min(1).max(MAX_RESULTS_HARD_CAP).default(DEFAULT_MAX_RESULTS),
  })
  .refine((s) => !s.from || !s.to || s.from <= s.to, { message: "'from' must not be after 'to'.", path: ["from"] })
  .transform((s) => {
    const hasAbsolute = Boolean(s.from || s.to);
    return {
      ...s,
      countries: unique(s.countries),
      cpvPrefixes: unique(s.cpvPrefixes),
      noticeTypes: unique(s.noticeTypes),
      daysBack: hasAbsolute ? undefined : (s.daysBack ?? DEFAULT_DAYS_BACK),
    };
  });

export type TedScope = z.output<typeof scopeSchema>;
export type TedScopeInput = z.input<typeof scopeSchema>;

export class ScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScopeError";
  }
}

/** Validates (and fills in defaults for) a scope. Throws ScopeError with a readable message. */
export function parseScope(input: TedScopeInput = {}): TedScope {
  const result = scopeSchema.safeParse(input);
  if (!result.success) {
    throw new ScopeError(result.error.issues.map((i) => i.message).join(" "));
  }
  return result.data;
}

export function defaultScope(): TedScope {
  return parseScope({});
}

/** The expert query string for TED. The scope is validated again here, so this is safe to call with any object. */
export function buildQuery(input: TedScopeInput = {}): string {
  const scope = parseScope(input);
  const parts: string[] = [`buyer-country IN (${scope.countries.join(" ")})`];

  if (scope.daysBack !== undefined) parts.push(`publication-date>=today(-${scope.daysBack})`);
  if (scope.from) parts.push(`publication-date>=${scope.from}`);
  if (scope.to) parts.push(`publication-date<=${scope.to}`);

  parts.push(`notice-type IN (${scope.noticeTypes.join(" ")})`);
  parts.push(`(${scope.cpvPrefixes.map((p) => `classification-cpv=${p}*`).join(" OR ")})`);

  return `${parts.join(" AND ")} SORT BY publication-date DESC`;
}
