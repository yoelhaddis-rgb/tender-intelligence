/**
 * Fill the embedding cache for the semantic baseline (dataset notices + catalog entries).
 *   APP_MODE=live npm run eval:embed
 * Goes through the AiCall ledger and budget cap. Cached texts are not sent again.
 */
import "dotenv/config";
import { getAiConfig } from "@/lib/ai/config";
import { CATALOG } from "@/lib/catalog";
import { db } from "@/lib/db/client";
import { embedTexts, EMBEDDING_MODEL, NotRunError } from "@/lib/evaluation/embeddings";
import { catalogEmbeddingText } from "@/lib/evaluation/methods";
import { currentDatasetVersion, isTestDataset } from "@/lib/evaluation/runner";

async function main() {
  const config = getAiConfig();
  const version = await currentDatasetVersion(db);
  if (!version) throw new Error("No dataset. Run npm run eval:build-dataset first.");
  const labels = await db.evalLabel.findMany({
    where: { datasetVersion: version },
    include: { tender: { select: { title: true, description: true, analysisText: true, dataCategory: true } } },
  });
  const notices = labels.filter((l) => isTestDataset(version) || l.tender.dataCategory === "REAL_PUBLIC");
  const texts = [
    ...CATALOG.map(catalogEmbeddingText),
    ...notices.map((l) => (l.tender.analysisText.trim() ? l.tender.analysisText : `${l.tender.title}\n${l.tender.description}`)),
  ];
  console.log(`Embedding ${texts.length} texts (${CATALOG.length} catalog entries, ${notices.length} notices) with ${EMBEDDING_MODEL} | mode ${config.mode} | tier ${config.billingTier}`);
  const { usage } = await embedTexts(texts, { db, config });
  console.log(usage);
}

main()
  .catch((e) => {
    console.error(e instanceof NotRunError ? `Not run: ${e.message}` : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
