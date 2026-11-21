import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { DatasetDefinition } from "./build";
import { isTestDataset, versionNumber } from "./run-types";

/**
 * Dataset definition files, the archive of the exact input records, and the membership check.
 * Real definitions live in src/fixtures/eval (committed). The fake e2e definition lives in prisma/eval-cache (not committed).
 */

export const DATASET_DIR = path.join("src", "fixtures", "eval");
export const TEST_DATASET_DIR = path.join("prisma", "eval-cache");

export function defaultDatasetDir(version: string): string {
  return isTestDataset(version) ? TEST_DATASET_DIR : DATASET_DIR;
}

export function datasetFile(version: string, dir = defaultDatasetDir(version)): string {
  return path.join(dir, `dataset-${version}.json`);
}

export function recordsFile(version: string, dir = defaultDatasetDir(version)): string {
  return path.join(dir, `dataset-${version}-records.json`);
}

export function loadDefinition(version: string, dir = defaultDatasetDir(version)): DatasetDefinition | null {
  if (versionNumber(version) === null && !isTestDataset(version)) return null;
  const file = datasetFile(version, dir);
  if (!existsSync(file)) return null;
  const def = JSON.parse(readFileSync(file, "utf8")) as DatasetDefinition;
  if (def.datasetVersion !== version) throw new Error(`Definition version does not match ${version}.`);
  return def;
}

/** Real dataset versions that have a definition file, oldest first. */
export function definitionVersions(dir = DATASET_DIR): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((f) => /^dataset-(v\d+)\.json$/.exec(f)?.[1])
    .filter((v): v is string => !!v)
    .sort((a, b) => versionNumber(a)! - versionNumber(b)!);
}

export type MembershipRow = { publicationNumber: string; split: string };

/**
 * Compare the EvalLabel rows of ONE dataset version with its definition: exactly the same notices,
 * each in the same split. Returns plain-English problems (empty = OK). Rows of other versions are not passed in.
 */
export function validateMembership(def: Pick<DatasetDefinition, "datasetVersion" | "items">, rows: readonly MembershipRow[]): string[] {
  const problems: string[] = [];
  const want = new Map(def.items.map((i) => [i.publicationNumber, i.split]));
  if (want.size !== def.items.length) problems.push("Duplicate notice in the dataset definition.");
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.publicationNumber, (seen.get(r.publicationNumber) ?? 0) + 1);
  for (const [pub, n] of seen) if (n > 1) problems.push(`${pub} has ${n} label rows in ${def.datasetVersion}.`);
  for (const [pub, split] of want) {
    const row = rows.find((r) => r.publicationNumber === pub);
    if (!row) problems.push(`${pub} is in the ${def.datasetVersion} definition but has no label row.`);
    else if (row.split !== split) problems.push(`${pub} is ${split} in the definition but ${row.split} in the database.`);
  }
  for (const pub of seen.keys()) {
    if (!want.has(pub)) problems.push(`${pub} has a label row in ${def.datasetVersion} but is not in its definition.`);
  }
  return problems;
}

/** One input record of the dataset, as it was in the database when the set was built (public TED data). */
export type ArchivedRecord = {
  publicationNumber: string;
  title: string;
  description: string;
  buyerName: string | null;
  buyerCountry: string | null;
  cpvCodes: string[];
  noticeType: string | null;
  language: string | null;
  publicationDate: string | null;
  deadline: string | null;
  estimatedValue: number | null;
  currency: string | null;
  sourceUrl: string | null;
  analysisText: string;
  contentHash: string;
  /** The raw TED record (JSON text), exactly as imported. */
  rawJson: string | null;
};

export type RecordArchive = {
  datasetVersion: string;
  archivedAt: string;
  note: string;
  records: ArchivedRecord[];
};

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Every definition item must be in the archive exactly once, with a content hash that matches its text. */
export function checkArchive(def: Pick<DatasetDefinition, "datasetVersion" | "items">, archive: RecordArchive): string[] {
  const problems: string[] = [];
  if (archive.datasetVersion !== def.datasetVersion) {
    problems.push(`The archive is for ${archive.datasetVersion}, not ${def.datasetVersion}.`);
  }
  const byPub = new Map<string, ArchivedRecord[]>();
  for (const r of archive.records) byPub.set(r.publicationNumber, [...(byPub.get(r.publicationNumber) ?? []), r]);
  for (const item of def.items) {
    const hits = byPub.get(item.publicationNumber) ?? [];
    if (hits.length === 0) problems.push(`${item.publicationNumber} is missing from the archive.`);
    else if (hits.length > 1) problems.push(`${item.publicationNumber} is in the archive ${hits.length} times.`);
    else if (hits[0].contentHash !== item.contentHash) problems.push(`${item.publicationNumber}: content drift from the dataset definition.`);
    else if (sha256(hits[0].analysisText) !== hits[0].contentHash) {
      problems.push(`${item.publicationNumber}: the archived text does not match its content hash.`);
    }
  }
  const want = new Set(def.items.map((i) => i.publicationNumber));
  for (const pub of byPub.keys()) if (!want.has(pub)) problems.push(`${pub} is in the archive but not in the definition.`);
  return problems;
}

/** Validate the saved reference before restoring records or scoring a real version. */
export function readArchive(def: DatasetDefinition, dir?: string): RecordArchive {
  const file = recordsFile(def.datasetVersion, dir);
  if (!existsSync(file)) throw new Error(`No archive for ${def.datasetVersion}.`);
  const archive: RecordArchive = JSON.parse(readFileSync(file, "utf8"));
  const problems = checkArchive(def, archive);
  if (problems.length) throw new Error(`Invalid archive for ${def.datasetVersion}: ${problems.join(" ")}`);
  return archive;
}

type TenderRow = {
  sourceId: string; title: string; description: string; buyerName: string | null; buyerCountry: string | null; cpvCodes: string;
  noticeType: string | null; language: string | null; publicationDate: Date | null; deadline: Date | null; estimatedValue: number | null;
  currency: string | null; sourceUrl: string | null; analysisText: string; contentHash: string; rawJson: string | null;
};

export function toArchivedRecord(t: TenderRow): ArchivedRecord {
  return {
    publicationNumber: t.sourceId, title: t.title, description: t.description, buyerName: t.buyerName, buyerCountry: t.buyerCountry,
    cpvCodes: JSON.parse(t.cpvCodes) as string[], noticeType: t.noticeType, language: t.language,
    publicationDate: t.publicationDate?.toISOString() ?? null, deadline: t.deadline?.toISOString() ?? null,
    estimatedValue: t.estimatedValue, currency: t.currency, sourceUrl: t.sourceUrl,
    analysisText: t.analysisText, contentHash: t.contentHash, rawJson: t.rawJson,
  };
}

/** Tender fields for a notice restored from the archive (source TED, real public data). */
export function tenderDataFromArchive(r: ArchivedRecord) {
  return {
    source: "TED", sourceId: r.publicationNumber, dataCategory: "REAL_PUBLIC", title: r.title, description: r.description,
    buyerName: r.buyerName, buyerCountry: r.buyerCountry, cpvCodes: JSON.stringify(r.cpvCodes), noticeType: r.noticeType,
    language: r.language, publicationDate: r.publicationDate ? new Date(r.publicationDate) : null,
    deadline: r.deadline ? new Date(r.deadline) : null, estimatedValue: r.estimatedValue, currency: r.currency,
    sourceUrl: r.sourceUrl, analysisText: r.analysisText, contentHash: r.contentHash, rawJson: r.rawJson,
  };
}

export const TENDER_ARCHIVE_SELECT = {
  sourceId: true, title: true, description: true, buyerName: true, buyerCountry: true, cpvCodes: true, noticeType: true,
  language: true, publicationDate: true, deadline: true, estimatedValue: true, currency: true, sourceUrl: true,
  analysisText: true, contentHash: true, rawJson: true,
} as const;
