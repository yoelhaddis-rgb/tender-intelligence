import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { TedClientOptions } from "./client";

/**
 * Fixture mode (TED_FIXTURE_MODE=1): serves the saved TED responses from tests/fixtures/ted instead of
 * calling the live API. Used by the Playwright tests and for offline demos. These are real, trimmed TED records.
 */
export function createFixtureFetch(dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "tests", "fixtures", "ted")): typeof fetch {
  return (async () => {
    const notices: unknown[] = [];
    for (const file of readdirSync(/*turbopackIgnore: true*/ dir).filter((f) => f.endsWith(".json")).sort()) {
      const json = JSON.parse(readFileSync(path.join(/*turbopackIgnore: true*/ dir, file), "utf8")) as { response?: { notices?: unknown[] } };
      notices.push(...(json.response?.notices ?? []));
    }
    return new Response(
      JSON.stringify({ notices, totalNoticeCount: notices.length, iterationNextToken: null, timedOut: false }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
}

/** Client options for the running app / CLI: fixture mode when TED_FIXTURE_MODE=1, otherwise the live API. */
export function tedClientOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): TedClientOptions {
  return env.TED_FIXTURE_MODE === "1" ? { fetchImpl: createFixtureFetch(), pageDelayMs: 0 } : {};
}
