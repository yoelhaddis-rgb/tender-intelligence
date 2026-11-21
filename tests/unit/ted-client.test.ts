import { describe, expect, it, vi } from "vitest";
import { TED_FIELDS, TED_SEARCH_URL, TedError, fetchTedNotices } from "@/lib/ingestion/ted/client";

const noSleep = async () => {};
const fast = { sleep: noSleep, backoffMs: 0, pageDelayMs: 0 };

function notice(n: number) {
  return { "publication-number": `${100000 + n}-2026`, "title-proc": { eng: `Notice ${n}` } };
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function mockFetch(...responses: (Response | Error | (() => Promise<Response>))[]) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra request");
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next() : next;
  });
  return fn;
}
const asFetch = (fn: ReturnType<typeof mockFetch>) => fn as unknown as typeof fetch;

describe("TED client", () => {
  it("sends one POST to the fixed URL with the expected body", async () => {
    const fn = mockFetch(json({ notices: [notice(1)], totalNoticeCount: 1, iterationNextToken: null }));
    await fetchTedNotices({ maxResults: 30 }, { ...fast, fetchImpl: asFetch(fn) });
    expect(fn).toHaveBeenCalledTimes(1);
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(TED_SEARCH_URL);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    const body = JSON.parse(init.body as string);
    expect(body.limit).toBe(30);
    expect(body.paginationMode).toBe("ITERATION");
    expect(body.fields).toEqual([...TED_FIELDS]);
    expect(body.query).toContain("buyer-country IN (DEU NLD AUT BEL CHE LUX)");
    expect(body.iterationNextToken).toBeUndefined();
  });

  it("retries a 500 and then succeeds", async () => {
    const fn = mockFetch(json({ message: "boom" }, 500), json({ notices: [notice(1)], totalNoticeCount: 7 }));
    const result = await fetchTedNotices({ maxResults: 10 }, { ...fast, fetchImpl: asFetch(fn) });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(result.records).toHaveLength(1);
    expect(result.totalNoticeCount).toBe(7);
  });

  it("gives up after 2 retries on 429", async () => {
    const fn = mockFetch(json({}, 429), json({}, 429), json({}, 429));
    await expect(fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) })).rejects.toMatchObject({ kind: "http", status: 429 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry a 400 and passes TED's message on", async () => {
    const fn = mockFetch(json({ message: "QUERY_SYNTAX_ERROR" }, 400));
    await expect(fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) })).rejects.toMatchObject({ kind: "bad_request" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a network error", async () => {
    const fn = mockFetch(new TypeError("fetch failed"), json({ notices: [] }));
    const result = await fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) });
    expect(result.records).toEqual([]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("fails with invalid_response on invalid JSON", async () => {
    const fn = mockFetch(new Response("<html>not json</html>", { status: 200 }));
    await expect(fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) })).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("fails with invalid_response when the envelope has no notices array", async () => {
    const fn = mockFetch(json({ hello: "world" }));
    await expect(fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) })).rejects.toBeInstanceOf(TedError);
  });

  it("times out when TED does not answer", async () => {
    const hang = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const fn = vi.fn(hang);
    await expect(
      fetchTedNotices({}, { ...fast, timeoutMs: 20, fetchImpl: fn as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: "timeout" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("follows the iteration token across pages and stops at maxResults", async () => {
    const page1 = Array.from({ length: 250 }, (_, i) => notice(i));
    const page2 = Array.from({ length: 250 }, (_, i) => notice(250 + i));
    const fn = mockFetch(
      json({ notices: page1, totalNoticeCount: 900, iterationNextToken: "tok1" }),
      json({ notices: page2, totalNoticeCount: 900, iterationNextToken: "tok2" }),
    );
    const sleep = vi.fn(async () => {});
    const result = await fetchTedNotices({ maxResults: 400 }, { ...fast, sleep, pageDelayMs: 1000, fetchImpl: asFetch(fn) });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(JSON.parse((fn.mock.calls[1][1] as RequestInit).body as string).iterationNextToken).toBe("tok1");
    expect(JSON.parse((fn.mock.calls[0][1] as RequestInit).body as string).limit).toBe(250);
    expect(result.records).toHaveLength(400);
    expect(result.totalNoticeCount).toBe(900);
    expect(sleep).toHaveBeenCalledWith(1000); // polite pause between pages
  });

  it("never asks for more than 500 in one import", async () => {
    await expect(fetchTedNotices({ maxResults: 501 }, { ...fast, fetchImpl: asFetch(mockFetch()) })).rejects.toThrow();
  });

  it("skips invalid notices, de-duplicates, and reports the rejected ones", async () => {
    const fn = mockFetch(
      json({ notices: [notice(1), notice(1), { "title-proc": { eng: "no number" } }, { "publication-number": "bad" }] }),
    );
    const result = await fetchTedNotices({}, { ...fast, fetchImpl: asFetch(fn) });
    expect(result.records).toHaveLength(1);
    expect(result.rejected).toHaveLength(2);
    expect(result.rejected[1].publicationNumber).toBe("bad");
  });

  it("returns the first page and flags stoppedEarly when page 2 fails", async () => {
    const fn = mockFetch(
      json({ notices: [notice(1)], iterationNextToken: "t" }),
      json({}, 503),
      json({}, 503),
      json({}, 503),
    );
    const result = await fetchTedNotices({ maxResults: 250 }, { ...fast, fetchImpl: asFetch(fn) });
    // limit 250 and only 1 notice returned, but a token was given, so a second page is tried.
    expect(result.records).toHaveLength(1);
    expect(result.stoppedEarly?.kind).toBe("http");
  });
});
