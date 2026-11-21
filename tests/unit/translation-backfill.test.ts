import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createEvalTestDb, hash } from "../support/eval-db";
import { getAiConfig } from "@/lib/ai/config";
import { translateNotice } from "@/lib/translation/backfill";
import { englishFor } from "@/lib/translation/english";

let testDb: ReturnType<typeof createEvalTestDb>;
beforeAll(() => { testDb = createEvalTestDb("translation"); });
afterAll(async () => { await testDb.close(); });

it("reserves budget before dispatch, charges measured usage, and reuses the same revision", async () => {
  const { db } = testDb;
  const source = { sourceId: "fake-unit", source: "SYNTHETIC", title: "Pumpen", description: "Zwei Pumpen", analysisText: "Pumpen. Zwei Pumpen." };
  const t = await db.tender.create({ data: { ...source, contentHash: hash(source.analysisText) }, include: { translations: true } });
  const config = getAiConfig({ APP_MODE: "live", AI_BILLING_TIER: "paid" });
  // A local stub exercises the live ledger path without network access.
  const analyze = vi.fn().mockResolvedValue({ rawText: '{"title":"Pumps","description":"Two pumps"}', inputTokens: 20, outputTokens: 10, durationMs: 10 });
  const stub = { id: "gemini", model: config.model, isRecorded: false, analyze };
  await expect(translateNotice(db, t, { ...config, budgetCapEur: 0 }, stub)).rejects.toThrow("Budget cap");
  expect(analyze).not.toHaveBeenCalled();
  await expect(translateNotice(db, t, config, stub)).resolves.toBe("translated");
  expect(await db.aiCall.findFirstOrThrow()).toMatchObject({ status: "SETTLED", inputTokens: 20, outputTokens: 10 });
  const cached = await db.tender.findUniqueOrThrow({ where: { id: t.id }, include: { translations: true } });
  await expect(translateNotice(db, cached, config, stub)).resolves.toBe("cached");
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(cached.contentHash).toBe(hash(source.analysisText));
  expect(englishFor({ ...cached, contentHash: hash("edited") })).toBeNull();
  expect(await db.analysis.count()).toBe(0);
  expect(await db.evalLabel.count()).toBe(0);
});
