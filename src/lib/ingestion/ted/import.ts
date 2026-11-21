import type { PrismaClient } from "@/generated/prisma/client";
import { fetchTedNotices, TedError, type FetchResult, type TedClientOptions } from "./client";
import { normalizeNotice, type NormalizedTender } from "./normalize";
import { buildQuery, parseScope, type TedScope, type TedScopeInput } from "./query";
import { PUBLICATION_NUMBER } from "./schema";

export type ImportStatus = "DONE" | "PARTIAL" | "FAILED";

export type ImportSummary = {
  batchId: string | null;
  status: ImportStatus;
  /** Notices that were fetched and usable. */
  fetched: number;
  created: number;
  /** Already in the database (this includes `updated`). */
  duplicates: number;
  /** Duplicates whose text changed at TED, so the stored text was refreshed. */
  updated: number;
  errors: string[];
  /** How many notices TED says match the scope in total. */
  totalInScope: number | null;
  requestedMax: number;
  /** Facts about the fetched notices (not about what was new). */
  withDeadline: number;
  withValue: number;
  withDescription: number;
  truncatedDescriptions: number;
  /** Plain-English message for the UI when something went wrong. */
  message: string | null;
  /** "unreachable" = TED did not answer; "rejected" = TED refused the query. */
  failure: "unreachable" | "rejected" | null;
};

export type PreviewItem = {
  sourceId: string;
  title: string;
  buyerName: string | null;
  buyerCountry: string | null;
  publicationDate: string | null;
  deadline: string | null;
  cpvCodes: string[];
  /** "new" = not in the database yet; "imported" = same text already saved; "changed" = saved, but text differs. */
  status: "new" | "imported" | "changed";
};

export type PreviewResult = {
  items: PreviewItem[];
  totalInScope: number | null;
  errors: string[];
  query: string;
  message: string | null;
  failure: "unreachable" | "rejected" | null;
  truncatedDescriptions: number;
};

export type ImportOptions = {
  client?: TedClientOptions;
  /** Only save these publication numbers (used by "Import these notices" so the saved list equals the preview). */
  onlyIds?: string[];
};

const FRIENDLY_UNREACHABLE = "TED did not respond. Your existing tenders are safe. Try again later.";

export function describeTedError(error: unknown): { message: string; failure: "unreachable" | "rejected" } {
  if (error instanceof TedError) {
    if (error.kind === "bad_request") {
      return { message: `TED did not accept this search. ${error.message} Your existing tenders are safe.`, failure: "rejected" };
    }
    return { message: FRIENDLY_UNREACHABLE, failure: "unreachable" };
  }
  return { message: FRIENDLY_UNREACHABLE, failure: "unreachable" };
}

type Normalised = { tenders: NormalizedTender[]; errors: string[] };

function normaliseAll(fetched: FetchResult, onlyIds?: string[]): Normalised {
  const only = onlyIds ? new Set(onlyIds) : null;
  const errors = fetched.rejected.map((r) => `${r.publicationNumber ?? "unknown notice"}: ${r.message}`);
  const tenders: NormalizedTender[] = [];
  for (const record of fetched.records) {
    if (only && !only.has(record.notice["publication-number"])) continue;
    try {
      tenders.push(normalizeNotice(record));
    } catch (error) {
      errors.push(`${record.notice["publication-number"]}: ${error instanceof Error ? error.message : "Could not read this notice."}`);
    }
  }
  return { tenders, errors };
}

function dataFor(t: NormalizedTender) {
  return {
    title: t.title,
    description: t.description,
    buyerName: t.buyerName,
    buyerCountry: t.buyerCountry,
    cpvCodes: JSON.stringify(t.cpvCodes),
    noticeType: t.noticeType,
    language: t.language,
    publicationDate: t.publicationDate,
    deadline: t.deadline,
    estimatedValue: t.estimatedValue,
    currency: t.currency,
    sourceUrl: t.sourceUrl,
    analysisText: t.analysisText,
    contentHash: t.contentHash,
    rawJson: t.rawJson,
  };
}

function validIds(ids: string[] | undefined): string[] | undefined {
  return ids?.filter((id) => PUBLICATION_NUMBER.test(id));
}

/** Fetches and normalises without saving anything. Marks notices that are already in the database. */
export async function previewTedImport(
  scopeInput: TedScopeInput | TedScope,
  db: PrismaClient,
  options: ImportOptions = {},
): Promise<PreviewResult> {
  const scope = parseScope(scopeInput);
  const query = buildQuery(scope);
  let fetched: FetchResult;
  try {
    fetched = await fetchTedNotices(scope, options.client);
  } catch (error) {
    const { message, failure } = describeTedError(error);
    return { items: [], totalInScope: null, errors: [], query, message, failure, truncatedDescriptions: 0 };
  }

  const { tenders, errors } = normaliseAll(fetched);
  const existing = await db.tender.findMany({
    where: { source: "TED", sourceId: { in: tenders.map((t) => t.sourceId) } },
    select: { sourceId: true, contentHash: true },
  });
  const hashes = new Map(existing.map((e) => [e.sourceId, e.contentHash]));

  return {
    items: tenders.map((t) => ({
      sourceId: t.sourceId,
      title: t.title,
      buyerName: t.buyerName,
      buyerCountry: t.buyerCountry,
      publicationDate: t.publicationDate?.toISOString() ?? null,
      deadline: t.deadline?.toISOString() ?? null,
      cpvCodes: t.cpvCodes,
      status: !hashes.has(t.sourceId) ? "new" : hashes.get(t.sourceId) === t.contentHash ? "imported" : "changed",
    })),
    totalInScope: fetched.totalNoticeCount,
    errors,
    query,
    message: fetched.stoppedEarly ? `Only part of the list could be loaded. ${describeTedError(fetched.stoppedEarly).message}` : null,
    failure: null,
    truncatedDescriptions: tenders.filter((t) => t.descriptionTruncated).length,
  };
}

/**
 * Runs one import: fetch from TED, save new notices, refresh changed ones, count the rest as duplicates.
 * Never throws for TED problems: the batch is saved as FAILED and existing tenders are not touched.
 */
export async function runTedImport(
  scopeInput: TedScopeInput | TedScope,
  db: PrismaClient,
  options: ImportOptions = {},
): Promise<ImportSummary> {
  const scope = parseScope(scopeInput);
  const query = buildQuery(scope);
  const batch = await db.importBatch.create({
    data: { source: "TED", query: JSON.stringify({ scope, expertQuery: query }), requestedMax: scope.maxResults, status: "RUNNING" },
  });

  const summary: ImportSummary = {
    batchId: batch.id,
    status: "DONE",
    fetched: 0,
    created: 0,
    duplicates: 0,
    updated: 0,
    errors: [],
    totalInScope: null,
    requestedMax: scope.maxResults,
    withDeadline: 0,
    withValue: 0,
    withDescription: 0,
    truncatedDescriptions: 0,
    message: null,
    failure: null,
  };

  const finish = async () => {
    await db.importBatch.update({
      where: { id: batch.id },
      data: {
        fetched: summary.fetched,
        created: summary.created,
        duplicates: summary.duplicates,
        errors: JSON.stringify(summary.errors),
        status: summary.status,
        finishedAt: new Date(),
        query: JSON.stringify({
          scope,
          expertQuery: query,
          totalInScope: summary.totalInScope,
          updated: summary.updated,
          truncatedDescriptions: summary.truncatedDescriptions,
        }),
      },
    });
    return summary;
  };

  let fetched: FetchResult;
  try {
    fetched = await fetchTedNotices(scope, options.client);
  } catch (error) {
    const { message, failure } = describeTedError(error);
    summary.status = "FAILED";
    summary.message = message;
    summary.failure = failure;
    summary.errors = [error instanceof Error ? error.message : String(error)];
    return finish();
  }

  summary.totalInScope = fetched.totalNoticeCount;
  const { tenders, errors } = normaliseAll(fetched, validIds(options.onlyIds));
  summary.errors.push(...errors);
  summary.fetched = tenders.length;
  summary.withDeadline = tenders.filter((t) => t.deadline).length;
  summary.withValue = tenders.filter((t) => t.estimatedValue !== null).length;
  summary.withDescription = tenders.filter((t) => t.description).length;
  summary.truncatedDescriptions = tenders.filter((t) => t.descriptionTruncated).length;

  const existing = await db.tender.findMany({
    where: { source: "TED", sourceId: { in: tenders.map((t) => t.sourceId) } },
    select: { sourceId: true, contentHash: true },
  });
  const hashes = new Map(existing.map((e) => [e.sourceId, e.contentHash]));

  for (const t of tenders) {
    try {
      const known = hashes.get(t.sourceId);
      if (known === undefined) {
        await db.tender.create({
          data: { source: "TED", sourceId: t.sourceId, dataCategory: "REAL_PUBLIC", importBatchId: batch.id, ...dataFor(t) },
        });
        summary.created++;
      } else if (known === t.contentHash) {
        summary.duplicates++;
      } else {
        await db.tender.update({ where: { source_sourceId: { source: "TED", sourceId: t.sourceId } }, data: dataFor(t) });
        summary.duplicates++;
        summary.updated++;
      }
    } catch (error) {
      summary.errors.push(`${t.sourceId}: ${error instanceof Error ? error.message.slice(0, 200) : "Could not save this notice."}`);
    }
  }

  const saved = summary.created + summary.duplicates;
  if (fetched.stoppedEarly) {
    summary.errors.push(`Stopped early: ${fetched.stoppedEarly.message}`);
    summary.message = `Only part of the list could be loaded. ${describeTedError(fetched.stoppedEarly).message}`;
  }
  summary.status = summary.errors.length === 0 ? "DONE" : saved > 0 ? "PARTIAL" : "FAILED";
  if (summary.status === "FAILED" && !summary.message) summary.message = "No notices could be saved. See the errors below.";
  return finish();
}
