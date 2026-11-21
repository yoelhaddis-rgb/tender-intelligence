import { buildQuery, parseScope, type TedScope, type TedScopeInput } from "./query";
import { tedEnvelopeSchema, tedNoticeSchema, type TedRecord } from "./schema";

/** Fixed endpoint. There is no way to pass another host or URL (no SSRF). */
export const TED_SEARCH_URL = "https://api.ted.europa.eu/v3/notices/search";
/** TED allows at most 250 notices per page. */
export const TED_MAX_PAGE_SIZE = 250;

/** Only these fields are requested. Links are not needed: the notice URL follows a fixed pattern. */
export const TED_FIELDS = [
  "publication-number",
  "notice-title",
  "title-proc",
  "description-proc",
  "description-lot",
  "buyer-name",
  "buyer-country",
  "classification-cpv",
  "publication-date",
  "deadline-receipt-tender-date-lot",
  "notice-type",
  "estimated-value-proc",
  "estimated-value-lot",
  "estimated-value-cur-proc",
] as const;

export type TedErrorKind = "timeout" | "network" | "http" | "bad_request" | "invalid_response";

export class TedError extends Error {
  readonly kind: TedErrorKind;
  readonly status?: number;
  constructor(kind: TedErrorKind, message: string, status?: number) {
    super(message);
    this.name = "TedError";
    this.kind = kind;
    this.status = status;
  }
}

export type TedClientOptions = {
  /** For tests and fixture mode. Defaults to the global fetch. The URL is still fixed. */
  fetchImpl?: typeof fetch;
  /** Per request. Default 20 000 ms. */
  timeoutMs?: number;
  /** Retries after a 429, 5xx or network error. Default 2. */
  maxRetries?: number;
  /** First backoff; doubles per retry. Default 1000 ms. */
  backoffMs?: number;
  /** Pause between pages. Default 1000 ms. */
  pageDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

export type FetchResult = {
  query: string;
  records: TedRecord[];
  /** Records that TED returned but that failed validation (no usable publication number, ...). */
  rejected: { publicationNumber: string | null; message: string }[];
  /** How many notices TED says match the query in total. */
  totalNoticeCount: number | null;
  requests: number;
  /** Set when a later page failed: `records` then holds what was fetched before. */
  stoppedEarly?: TedError;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_PAGES = 4; // 4 x 250 > hard cap of 500, with room for a short page.

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const raw = (await response.text()).slice(0, 2000);
    try {
      const json = JSON.parse(raw) as { message?: unknown };
      if (typeof json.message === "string") return json.message.slice(0, 300);
    } catch {
      // not JSON
    }
    return raw.slice(0, 200);
  } catch {
    return "";
  }
}

/** One POST with timeout and up to `maxRetries` retries on 429 / 5xx / network errors. */
async function postSearch(body: unknown, options: TedClientOptions) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxRetries = options.maxRetries ?? 2;
  const backoffMs = options.backoffMs ?? 1000;
  const sleep = options.sleep ?? defaultSleep;
  let lastError: TedError | undefined;
  let requests = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) await sleep(backoffMs * 2 ** (attempt - 1));
    requests++;

    let response: Response;
    try {
      response = await fetchImpl(TED_SEARCH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
        cache: "no-store",
      });
    } catch (error) {
      if (isTimeout(error)) throw new TedError("timeout", `TED did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
      lastError = new TedError("network", "Could not connect to TED.");
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      lastError = new TedError("http", `TED answered with status ${response.status}.`, response.status);
      continue;
    }
    if (!response.ok) {
      const detail = await readErrorDetail(response);
      throw new TedError(
        response.status === 400 ? "bad_request" : "http",
        `TED refused the request (status ${response.status})${detail ? `: ${detail}` : "."}`,
        response.status,
      );
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new TedError("invalid_response", "TED sent an answer that is not valid JSON.", response.status);
    }
    const envelope = tedEnvelopeSchema.safeParse(json);
    if (!envelope.success) {
      throw new TedError("invalid_response", "TED sent an answer in an unexpected format.", response.status);
    }
    return { envelope: envelope.data, requests };
  }

  throw lastError ?? new TedError("network", "Could not connect to TED.");
}

function publicationNumberOf(raw: unknown): string | null {
  if (raw && typeof raw === "object" && "publication-number" in raw) {
    const value = (raw as Record<string, unknown>)["publication-number"];
    if (typeof value === "string") return value.slice(0, 40);
  }
  return null;
}

/**
 * Fetches notices for a scope with ITERATION pagination, until `maxResults` (hard cap 500).
 * First-page failures throw a TedError. A failure on a later page returns what was fetched in `stoppedEarly`.
 */
export async function fetchTedNotices(scopeInput: TedScopeInput | TedScope, options: TedClientOptions = {}): Promise<FetchResult> {
  const scope = parseScope(scopeInput);
  const query = buildQuery(scope);
  const sleep = options.sleep ?? defaultSleep;
  const pageDelayMs = options.pageDelayMs ?? 1000;
  const limit = Math.min(TED_MAX_PAGE_SIZE, scope.maxResults);

  const records: TedRecord[] = [];
  const seen = new Set<string>();
  const rejected: FetchResult["rejected"] = [];
  let totalNoticeCount: number | null = null;
  let requests = 0;
  let token: string | undefined;
  let stoppedEarly: TedError | undefined;

  for (let page = 0; page < MAX_PAGES && records.length < scope.maxResults; page++) {
    if (page > 0) await sleep(pageDelayMs);

    const body = {
      query,
      fields: TED_FIELDS,
      limit,
      scope: "ALL",
      onlyLatestVersions: true,
      paginationMode: "ITERATION",
      ...(token ? { iterationNextToken: token } : {}),
    };

    let result;
    try {
      result = await postSearch(body, options);
    } catch (error) {
      if (page === 0 || !(error instanceof TedError)) throw error;
      stoppedEarly = error;
      break;
    }
    requests += result.requests;
    const { envelope } = result;
    totalNoticeCount = envelope.totalNoticeCount ?? totalNoticeCount;

    for (const raw of envelope.notices) {
      const parsed = tedNoticeSchema.safeParse(raw);
      if (!parsed.success) {
        rejected.push({ publicationNumber: publicationNumberOf(raw), message: parsed.error.issues[0]?.message ?? "Invalid notice." });
        continue;
      }
      const id = parsed.data["publication-number"];
      if (seen.has(id)) continue;
      seen.add(id);
      records.push({ notice: parsed.data, raw });
    }

    if (envelope.timedOut) {
      stoppedEarly = new TedError("timeout", "TED reported that the search timed out. The list may be incomplete.");
      break;
    }
    token = envelope.iterationNextToken ?? undefined;
    if (!token || envelope.notices.length === 0) break;
  }

  return {
    query,
    records: records.slice(0, scope.maxResults),
    rejected,
    totalNoticeCount,
    requests,
    stoppedEarly,
  };
}
