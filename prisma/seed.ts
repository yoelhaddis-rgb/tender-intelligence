/**
 * Loads the SYNTHETIC demo tenders and their simulated analyses.
 *   npm run db:seed      -> add or update the fixtures (safe to run many times)
 *   npm run demo:reset   -> same, and first delete all review decisions
 * Real (TED) tenders are never touched.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { SIMULATED_ANALYSIS, syntheticTenders } from "../src/fixtures/synthetic-tenders";

const DAY_MS = 24 * 60 * 60 * 1000;

async function main() {
  const resetDecisions = process.argv.includes("--reset-decisions");
  const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  try {
    if (resetDecisions) {
      const removed = await db.reviewDecision.deleteMany({});
      console.log(`Deleted ${removed.count} review decision(s).`);
    }

    const now = Date.now();
    let analyses = 0;

    for (const t of syntheticTenders) {
      const analysisText = `${t.title}\n\n${t.description}`;
      const contentHash = createHash("sha256").update(analysisText).digest("hex");
      const data = {
        dataCategory: "SYNTHETIC",
        title: t.title,
        description: t.description,
        buyerName: t.buyerName,
        buyerCountry: t.buyerCountry,
        cpvCodes: JSON.stringify(t.cpvCodes),
        noticeType: "Synthetic example",
        language: t.language,
        publicationDate: new Date(now - t.publishedDaysAgo * DAY_MS),
        deadline: new Date(now + t.deadlineInDays * DAY_MS),
        sourceUrl: null,
        analysisText,
        contentHash,
        rawJson: JSON.stringify({ synthetic: true, sourceId: t.sourceId }),
      };

      const tender = await db.tender.upsert({
        where: { source_sourceId: { source: "SYNTHETIC", sourceId: t.sourceId } },
        create: { source: "SYNTHETIC", sourceId: t.sourceId, ...data },
        update: data,
      });

      if (t.analysis) {
        const row = {
          status: "OK",
          priority: t.analysis.priority,
          opportunityType: t.analysis.opportunityType,
          suggestedBrand: t.analysis.suggestedBrand,
          output: JSON.stringify(t.analysis),
          isRecorded: true,
        };
        await db.analysis.upsert({
          where: {
            tenderId_method_model_promptVersion_sourceHash: {
              tenderId: tender.id,
              method: SIMULATED_ANALYSIS.method,
              model: SIMULATED_ANALYSIS.model,
              promptVersion: SIMULATED_ANALYSIS.promptVersion,
              sourceHash: contentHash,
            },
          },
          create: { tenderId: tender.id, ...SIMULATED_ANALYSIS, sourceHash: contentHash, ...row },
          update: row,
        });
        analyses += 1;
      }
    }

    console.log(`Seeded ${syntheticTenders.length} synthetic tenders and ${analyses} simulated analyses.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
