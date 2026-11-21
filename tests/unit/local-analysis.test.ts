import { afterEach, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { analyzeTenderAction } from "@/lib/ai/actions";
import { analyzeTender } from "@/lib/ai/analyze";
import { localAnalysisEnabled } from "@/lib/ai/local-analysis";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/ai/analyze", () => ({ analyzeTender: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([
  ["localhost:3000", "", "", false],
  ["demo.example.com", "1", "", false],
  ["localhost:3000", "1", "1", false],
  ["127.0.0.1:3010", "1", "", true],
])("checks production analysis access for %s, opt-in %s, Vercel %s", async (host, optIn, vercel, allowed) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("LOCAL_TENDER_ANALYSIS", String(optIn));
  vi.stubEnv("VERCEL", String(vercel));
  vi.mocked(headers).mockResolvedValue(new Headers({ host: String(host) }));
  expect(await localAnalysisEnabled()).toBe(allowed);
  if (!allowed) {
    expect((await analyzeTenderAction({ tenderId: "abc" })).ok).toBe(false);
    expect(analyzeTender).not.toHaveBeenCalled();
  }
});

it("blocks web analysis in live mode even when local replay is enabled", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_TENDER_ANALYSIS", "1");
  vi.stubEnv("APP_MODE", "live");
  vi.mocked(headers).mockResolvedValue(new Headers({ host: "localhost:3000" }));
  expect(await localAnalysisEnabled()).toBe(false);
  expect((await analyzeTenderAction({ tenderId: "abc" })).ok).toBe(false);
  expect(analyzeTender).not.toHaveBeenCalled();
});
