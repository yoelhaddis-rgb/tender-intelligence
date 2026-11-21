/**
 * Build (or re-apply) the fixed evaluation dataset.
 *   npm run eval:build-dataset              -> apply src/fixtures/eval/dataset-v1.json if it exists, else select and save it
 *   npm run eval:build-dataset -- --rebuild -> select again from the imported TED notices and overwrite the file
 *                                              (refused when human labels exist, unless --force)
 * Writes EvalLabel rows (split + assistant suggestion). Human labels are never overwritten.
 */
import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { CATALOG } from "../src/lib/catalog";
import { buildSuggestions, suggestionFields, type DatasetDefinition } from "../src/lib/evaluation/build";
import { DATASET_SEED, DATASET_VERSION, DEFAULT_QUOTAS, selectDataset, STRATA } from "../src/lib/evaluation/dataset";
import { syntheticTenders } from "../src/fixtures/synthetic-tenders";

const FILE = path.join(process.cwd(), "src", "fixtures", "eval", `dataset-${DATASET_VERSION}.json`);

async function main() {
  const { values } = parseArgs({ options: { rebuild: { type: "boolean", default: false }, force: { type: "boolean", default: false } } });
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }) });
  try {
    const labelled = await db.evalLabel.count({ where: { datasetVersion: DATASET_VERSION, label: { not: null } } });
    let def: DatasetDefinition;

    if (existsSync(FILE) && !values.rebuild) {
      def = JSON.parse(readFileSync(FILE, "utf8")) as DatasetDefinition;
      console.log(`Using the saved dataset definition ${path.relative(process.cwd(), FILE)} (${def.items.length} notices).`);
    } else {
      if (labelled > 0 && !values.force) {
        console.error(`${labelled} human label(s) exist for dataset ${DATASET_VERSION}. Rebuilding would change the dataset. Use --force if you really mean it.`);
        process.exitCode = 2;
        return;
      }
      const pool = await db.tender.findMany({
        where: { source: "TED", dataCategory: "REAL_PUBLIC" },
        select: { sourceId: true, title: true, analysisText: true, cpvCodes: true },
      });
      const { items, poolCounts, shortfall } = selectDataset(
        pool.map((t) => ({ publicationNumber: t.sourceId, title: t.title, text: t.analysisText, cpvCodes: JSON.parse(t.cpvCodes) as string[] })),
        CATALOG,
      );
      if (Object.keys(shortfall).length) console.warn("Not enough notices in some strata:", shortfall, "Import more with npm run import:ted.");
      def = {
        datasetVersion: DATASET_VERSION,
        createdAt: new Date().toISOString(),
        seed: DATASET_SEED,
        sampling:
          "Stratified, NOT random. Strata come from the keyword baseline terms and CPV codes (src/lib/evaluation/dataset.ts). " +
          "Within a stratum, notices are ordered by a seeded SHA-256 hash of the publication number and the first ones are taken; " +
          "in the irrelevant-looking stratum each kind of CPV noise gets one place first. Each stratum is split half DEV, half TEST by a second seeded hash.",
        biasWarning:
          "The set holds far more likely-relevant notices than daily TED traffic (the case says 3–5% are relevant). " +
          "Precision and the share of notices to read are therefore NOT what a user would see in practice. Recall per stratum is more transferable, but still a small sample.",
        pool: {
          description: `All REAL_PUBLIC TED notices in the local database when the set was built (import: npm run import:ted -- --max 250 --days 180).`,
          size: pool.length,
          strata: poolCounts,
        },
        quotas: DEFAULT_QUOTAS,
        items,
        syntheticSanityCheck: {
          note: "The SYNTHETIC fixtures are a sanity check only. They are never part of the dataset or the metrics.",
          sourceIds: syntheticTenders.map((t) => t.sourceId),
        },
      };
      mkdirSync(path.dirname(FILE), { recursive: true });
      writeFileSync(FILE, `${JSON.stringify(def, null, 2)}\n`);
      console.log(`Saved ${path.relative(process.cwd(), FILE)}. Pool: ${pool.length} notices, strata in pool:`, poolCounts);
    }

    const tenders = await db.tender.findMany({
      where: { source: "TED", dataCategory: "REAL_PUBLIC", sourceId: { in: def.items.map((i) => i.publicationNumber) } },
      select: { id: true, sourceId: true },
    });
    const idByPub = new Map(tenders.map((t) => [t.sourceId, t.id]));
    const missing = def.items.filter((i) => !idByPub.has(i.publicationNumber)).map((i) => i.publicationNumber);
    const suggestions = await buildSuggestions(db, tenders.map((t) => t.id), CATALOG);

    let created = 0, updated = 0, kept = 0;
    for (const item of def.items) {
      const tenderId = idByPub.get(item.publicationNumber);
      if (!tenderId) continue;
      const s = suggestions.get(tenderId)!;
      const existing = await db.evalLabel.findUnique({ where: { tenderId } });
      if (!existing) {
        await db.evalLabel.create({ data: { tenderId, split: item.split, datasetVersion: def.datasetVersion, ...suggestionFields(s) } });
        created++;
      } else if (existing.label === null) {
        await db.evalLabel.update({ where: { tenderId }, data: { split: item.split, datasetVersion: def.datasetVersion, ...suggestionFields(s) } });
        updated++;
      } else {
        // A person already decided: keep the label and the suggestion it was compared with.
        await db.evalLabel.update({ where: { tenderId }, data: { split: item.split, datasetVersion: def.datasetVersion } });
        kept++;
      }
    }
    const keep = [...idByPub.values()];
    const removed = await db.evalLabel.deleteMany({ where: { datasetVersion: def.datasetVersion, tenderId: { notIn: keep }, label: null } });

    console.log(`EvalLabel rows: ${created} created, ${updated} updated, ${kept} with a human label kept, ${removed.count} unlabelled leftovers removed.`);
    if (missing.length) console.warn(`${missing.length} notice(s) of the definition are not in this database: ${missing.join(", ")}. Import them first (npm run import:ted).`);

    console.log("\nComposition (stratum x split):");
    for (const stratum of STRATA) {
      const rows = def.items.filter((i) => i.stratum === stratum);
      console.log(`  ${stratum.padEnd(28)} total ${rows.length}  DEV ${rows.filter((r) => r.split === "DEV").length}  TEST ${rows.filter((r) => r.split === "TEST").length}`);
    }
    const counts: Record<string, number> = {};
    for (const s of suggestions.values()) counts[s.suggestedLabel] = (counts[s.suggestedLabel] ?? 0) + 1;
    console.log("Assistant suggestions (need human confirmation):", counts);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
