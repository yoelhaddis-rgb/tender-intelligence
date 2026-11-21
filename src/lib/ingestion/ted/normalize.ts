import { createHash } from "node:crypto";
import type { TedNotice, TedRecord } from "./schema";

/** Description text is cut at this many characters; a marker is added and `descriptionTruncated` is set. */
export const MAX_DESCRIPTION_CHARS = 20_000;
export const TRUNCATED_MARKER = "[truncated]";
/** Order used when `title-proc` is missing and we fall back to the (machine-assembled) `notice-title`. */
const TITLE_FALLBACK_LANGUAGES = ["eng", "deu", "nld"] as const;

/**
 * TED uses 3-letter country codes; the rest of the app (and the synthetic examples) use 2-letter codes.
 * The original 3-letter code stays in `rawJson`.
 */
export const ALPHA3_TO_ALPHA2: Record<string, string> = {
  AUT: "AT", BEL: "BE", BGR: "BG", HRV: "HR", CYP: "CY", CZE: "CZ", DNK: "DK", EST: "EE", FIN: "FI", FRA: "FR",
  DEU: "DE", GRC: "GR", HUN: "HU", IRL: "IE", ITA: "IT", LVA: "LV", LTU: "LT", LUX: "LU", MLT: "MT", NLD: "NL",
  POL: "PL", PRT: "PT", ROU: "RO", SVK: "SK", SVN: "SI", ESP: "ES", SWE: "SE", ISL: "IS", LIE: "LI", NOR: "NO",
  CHE: "CH",
};

export type NormalizedTender = {
  source: "TED";
  sourceId: string;
  title: string;
  description: string;
  descriptionTruncated: boolean;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  noticeType: string | null;
  /** 3-letter language code of the title, e.g. "deu". null when it could not be told. */
  language: string | null;
  publicationDate: Date | null;
  /** Earliest lot deadline. null when TED gives none. */
  deadline: Date | null;
  estimatedValue: number | null;
  currency: string | null;
  sourceUrl: string;
  analysisText: string;
  contentHash: string;
  rawJson: string;
};

export class NormalizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NormalizeError";
  }
}

type Multilingual = Record<string, string | string[]> | null | undefined;

function clean(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function values(entry: string | string[] | undefined): string[] {
  if (entry === undefined) return [];
  return (Array.isArray(entry) ? entry : [entry]).map(clean).filter(Boolean);
}

/** First non-empty value of a multilingual object. Returns the text and the language key. */
function firstText(obj: Multilingual, preferred: readonly string[] = []): { text: string; language: string } | null {
  if (!obj) return null;
  const order = [...preferred, ...Object.keys(obj)];
  for (const language of order) {
    const [text] = values(obj[language]);
    if (text) return { text, language };
  }
  return null;
}

/** Parses "2026-12-22+01:00" / "2026-12-22Z" / "2026-12-22" to a Date (start of that day in the given offset). */
export function parseTedDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:(Z)|([+-])(\d{2}):(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d, , sign, oh, om] = match;
  const utc = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const check = new Date(utc);
  if (check.getUTCMonth() !== Number(m) - 1 || check.getUTCDate() !== Number(d)) return null;
  const offsetMinutes = sign ? (sign === "-" ? -1 : 1) * (Number(oh) * 60 + Number(om)) : 0;
  return new Date(utc - offsetMinutes * 60_000);
}

function parseNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function capDescription(text: string): { text: string; truncated: boolean } {
  if (text.length <= MAX_DESCRIPTION_CHARS) return { text, truncated: false };
  let cut = text.slice(0, MAX_DESCRIPTION_CHARS);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1); // do not split a surrogate pair
  return { text: `${cut.trimEnd()}\n${TRUNCATED_MARKER}`, truncated: true };
}

export function noticeUrl(publicationNumber: string, lang = "en"): string {
  return `https://ted.europa.eu/${lang}/notice/-/detail/${publicationNumber}`;
}

function earliest(dates: Date[]): Date | null {
  if (dates.length === 0) return null;
  return dates.reduce((a, b) => (b.getTime() < a.getTime() ? b : a));
}

export function buildAnalysisText(parts: {
  title: string;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  description: string;
}): string {
  const buyer = parts.buyerName
    ? `${parts.buyerName}${parts.buyerCountry ? ` (${parts.buyerCountry})` : ""}`
    : parts.buyerCountry
      ? `not given (${parts.buyerCountry})`
      : "not given";
  return [
    `Title: ${parts.title}`,
    `Buyer: ${buyer}`,
    `CPV codes: ${parts.cpvCodes.length ? parts.cpvCodes.join(", ") : "not given"}`,
    "",
    "Description:",
    parts.description || "not given",
  ].join("\n");
}

/**
 * Turns one TED record into our own shape. Missing values stay null; nothing is invented.
 * Throws NormalizeError when there is no usable title at all.
 */
export function normalizeNotice(record: TedRecord | TedNotice, raw?: unknown): NormalizedTender {
  const notice: TedNotice = "notice" in record ? record.notice : record;
  const original = "notice" in record ? record.raw : raw;
  const sourceId = notice["publication-number"];

  // Title: original-language procedure title first, then the machine-translated notice title.
  const proc = firstText(notice["title-proc"]);
  const fallback = proc ? null : firstText(notice["notice-title"], TITLE_FALLBACK_LANGUAGES);
  const picked = proc ?? fallback;
  if (!picked) throw new NormalizeError("The notice has no title.");
  const title = picked.text;
  const language = picked.language;

  // Description: procedure description + unique lot descriptions.
  const texts: string[] = [];
  const seen = new Set<string>();
  const addText = (text: string) => {
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      texts.push(text);
    }
  };
  const descProc = notice["description-proc"];
  const descLot = notice["description-lot"];
  const proc2 = firstText(descProc, language ? [language] : []);
  if (proc2) addText(proc2.text);
  for (const entry of Object.values(descLot ?? {})) values(entry).forEach(addText);
  const { text: description, truncated } = capDescription(texts.join("\n\n").trim());

  // Buyer: same language as the title when possible.
  const buyer = firstText(notice["buyer-name"], language ? [language] : []);
  const buyerName = buyer?.text ?? null;
  const country3 = (notice["buyer-country"] ?? []).map((c) => c.trim().toUpperCase()).find(Boolean) ?? null;
  const buyerCountry = country3 ? (ALPHA3_TO_ALPHA2[country3] ?? country3) : null;

  const cpvCodes = [
    ...new Set(
      (notice["classification-cpv"] ?? [])
        .map((code) => /^\d{8}/.exec(code.trim())?.[0])
        .filter((code): code is string => Boolean(code)),
    ),
  ];

  const publicationDate = parseTedDate(notice["publication-date"]);
  const deadline = earliest(
    (notice["deadline-receipt-tender-date-lot"] ?? []).map(parseTedDate).filter((d): d is Date => d !== null),
  );

  // Value: the procedure value, or the single lot value. Several lot values are not added up (they may be alternatives).
  const lotValues = (notice["estimated-value-lot"] ?? []).map(parseNumber).filter((v): v is number => v !== null);
  const estimatedValue = parseNumber(notice["estimated-value-proc"]) ?? (lotValues.length === 1 ? lotValues[0] : null);
  const currency = estimatedValue !== null ? (notice["estimated-value-cur-proc"]?.trim() || null) : null;

  const analysisText = buildAnalysisText({ title, buyerName, buyerCountry, cpvCodes, description });

  return {
    source: "TED",
    sourceId,
    title,
    description,
    descriptionTruncated: truncated,
    buyerName,
    buyerCountry,
    cpvCodes,
    noticeType: notice["notice-type"]?.trim() || null,
    language,
    publicationDate,
    deadline,
    estimatedValue,
    currency,
    sourceUrl: noticeUrl(sourceId),
    analysisText,
    contentHash: createHash("sha256").update(analysisText).digest("hex"),
    rawJson: JSON.stringify(original ?? notice),
  };
}
