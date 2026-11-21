import "dotenv/config";
import { parseArgs } from "node:util";
import { db } from "../src/lib/db/client";
import { getAiConfig } from "../src/lib/ai/config";
import { createProvider } from "../src/lib/ai/providers";
import { needsTranslation, translateNotice } from "../src/lib/translation/backfill";

async function main() {
  const config = getAiConfig();
  const { values } = parseArgs({ options: { limit: { type: "string" }, all: { type: "boolean" } } });
  const limit = Number(values.limit ?? config.maxPerRun);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer.");
  const notices = await db.tender.findMany({
    where: values.all ? {} : { labels: { some: {} } }, include: { translations: true }, orderBy: { sourceId: "asc" },
  });
  const missing = notices.filter(needsTranslation);
  if (config.provider !== "gemini") throw new Error("Set AI_PROVIDER=gemini to translate notices.");
  const provider = missing.length ? createProvider(config) : null;
  let completed = 0;
  const batchSize = Math.min(limit, config.maxPerRun);
  for (const notice of missing) {
    if (!provider || completed >= batchSize) break;
    try {
      const status = await translateNotice(db, notice, config, provider);
      console.log(notice.sourceId, status);
      if (status === "translated") completed++;
    } catch (error) {
      process.exitCode = 1;
      console.error(notice.sourceId, error instanceof Error ? error.message : "Translation failed");
      if (config.mode === "live") break;
      // A recording may exist for a later notice even when this recording is missing.
    }
  }
  console.log(`${completed} translated. ${missing.length - completed} of ${notices.length} still need English or a pending job check.`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.$disconnect());
