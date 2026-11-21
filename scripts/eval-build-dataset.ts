/**
 * Build (or re-apply) a fixed evaluation dataset.
 *   npm run eval:build-dataset                        -> apply the newest src/fixtures/eval/dataset-vN.json
 *   npm run eval:build-dataset -- --version v1        -> apply one version
 *   npm run eval:build-dataset -- --from-archive      -> first restore missing notices from dataset-vN-records.json
 *   npm run eval:build-dataset -- --write-archive     -> save the exact input records of the version from the database
 *   npm run eval:build-dataset -- --rebuild [--force] -> select a NEW version (v2, v3, …) from the imported TED notices.
 *                                                        Refused when human labels exist, unless --force. Never reuses a version.
 * Writes EvalLabel rows of that version only (split + assistant suggestion). Human labels are never overwritten.
 * Refuses an incomplete build: nothing is written when a notice of the definition is missing.
 */
import "dotenv/config";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { CATALOG } from "../src/lib/catalog";
import { buildSuggestions, suggestionFields, type DatasetDefinition } from "../src/lib/evaluation/build";
import { DATASET_SEED, DEFAULT_QUOTAS, selectDataset, STRATA } from "../src/lib/evaluation/dataset";
import {
  checkArchive, DATASET_DIR, datasetFile, definitionVersions, loadDefinition, readArchive, recordsFile, TENDER_ARCHIVE_SELECT,
  tenderDataFromArchive, toArchivedRecord, validateMembership, type RecordArchive,
} from "../src/lib/evaluation/definition";
import { latestRealVersion, nextDatasetVersion } from "../src/lib/evaluation/run-types";
import { syntheticTenders } from "../src/fixtures/synthetic-tenders";

class Refused extends Error {}

/** Folder of the definition and records files. EVAL_DATASET_DIR is only for tests (never src/fixtures in a test). */
const DIR = process.env.EVAL_DATASET_DIR ?? DATASET_DIR;

function rel(file: string) {
  return path.relative(process.cwd(), path.resolve(file));
}

async function writeArchive(db: PrismaClient, def: DatasetDefinition): Promise<RecordArchive> {
  const tenders = await db.tender.findMany({
    where: { source: "TED", dataCategory: "REAL_PUBLIC", sourceId: { in: def.items.map((i) => i.publicationNumber) } },
    select: TENDER_ARCHIVE_SELECT,
  });
  const byPub = new Map(tenders.map((t) => [t.sourceId, t]));
  const missing = def.items.filter((i) => !byPub.has(i.publicationNumber)).map((i) => i.publicationNumber);
  if (missing.length) throw new Refused(`Cannot archive ${def.datasetVersion}: ${missing.length} notice(s) are not in this database: ${missing.join(", ")}.`);
  if (existsSync(recordsFile(def.datasetVersion, DIR))) throw new Refused("This version already has an archive. Create a new version.");
  const archive: RecordArchive = {
    datasetVersion: def.datasetVersion,
    archivedAt: new Date().toISOString(),
    note:
      "Public TED notices (ted.europa.eu) exactly as they were in the database used to build this dataset: normalised fields " +
      "(src/lib/ingestion/ted/normalize.ts) and the raw TED record. contentHash = SHA-256 of analysisText.",
    records: def.items.map((i) => toArchivedRecord(byPub.get(i.publicationNumber)!)),
  };
  const problems = checkArchive(def, archive);
  if (problems.length) throw new Refused(`The archive would be incomplete: ${problems.join(" ")}`);
  writeFileSync(recordsFile(def.datasetVersion, DIR), `${JSON.stringify(archive, null, 1)}\n`, { flag: "wx" });
  console.log(`Saved ${rel(recordsFile(def.datasetVersion, DIR))} (${archive.records.length} records).`);
  return archive;
}

async function restoreFromArchive(db: Prisma.TransactionClient, def: DatasetDefinition) {
  const archive = readArchive(def, DIR);
  const existing = await db.tender.findMany({
    where: { source: "TED", sourceId: { in: archive.records.map((r) => r.publicationNumber) } },
    select: { sourceId: true, contentHash: true },
  });
  const known = new Map(existing.map((e) => [e.sourceId, e.contentHash]));
  for (const r of archive.records) {
    if (known.has(r.publicationNumber) && known.get(r.publicationNumber) !== r.contentHash) {
      throw new Refused(`Content drift for ${r.publicationNumber}. Restore into a clean database or create a new version.`);
    }
  }
  let created = 0;
  for (const r of archive.records) {
    if (!known.has(r.publicationNumber)) {
      await db.tender.create({ data: tenderDataFromArchive(r) });
      created++;
    }
  }
  console.log(`Archive: ${created} notice(s) restored, ${archive.records.length - created} already in the database.`);
}

async function rebuild(db: PrismaClient, force: boolean): Promise<DatasetDefinition> {
  const dbVersions = (await db.evalLabel.groupBy({ by: ["datasetVersion"] })).map((r) => r.datasetVersion);
  const known = [...new Set([...dbVersions, ...definitionVersions(DIR)])];
  const labelled = await db.evalLabel.count({ where: { datasetVersion: { in: known.filter((v) => /^v\d+$/.test(v)) }, label: { not: null } } });
  if (labelled > 0 && !force) {
    throw new Refused(`${labelled} human label(s) exist (dataset ${latestRealVersion(known)}). A rebuild makes a new dataset version. Use --force if you really mean it.`);
  }
  const version = nextDatasetVersion(known);
  const pool = await db.tender.findMany({
    where: { source: "TED", dataCategory: "REAL_PUBLIC" },
    select: { sourceId: true, contentHash: true, title: true, analysisText: true, cpvCodes: true },
  });
  const seed = `wilo-tender-intelligence/eval/${version}`;
  const { items, poolCounts, shortfall } = selectDataset(
    pool.map((t) => ({ publicationNumber: t.sourceId, title: t.title, text: t.analysisText, cpvCodes: JSON.parse(t.cpvCodes) as string[] })),
    CATALOG,
    { seed: version === "v1" ? DATASET_SEED : seed },
  );
  if (Object.keys(shortfall).length) {
    throw new Refused(`Not enough notices in some strata (${JSON.stringify(shortfall)}). Import more with npm run import:ted. Nothing was written.`);
  }
  const hashes = new Map(pool.map(t => [t.sourceId, t.contentHash]));
  const def: DatasetDefinition = {
    datasetVersion: version,
    createdAt: new Date().toISOString(),
    seed: version === "v1" ? DATASET_SEED : seed,
    sampling:
      "Stratified, NOT random. Strata come from the keyword baseline terms and CPV codes (src/lib/evaluation/dataset.ts). " +
      "Within a stratum, notices are ordered by a seeded SHA-256 hash of the publication number and the first ones are taken; " +
      "in the irrelevant-looking stratum each kind of CPV noise gets one place first. Each stratum is split half DEV, half TEST by a second seeded hash.",
    biasWarning:
      "The set holds far more likely-relevant notices than daily TED traffic (the case says 3–5% are relevant). " +
      "Precision and the share of notices to read are therefore NOT what a user would see in practice. Recall per stratum is more transferable, but still a small sample.",
    pool: {
      description: "All REAL_PUBLIC TED notices in the local database when the set was built (import: npm run import:ted).",
      size: pool.length,
      strata: poolCounts,
    },
    quotas: DEFAULT_QUOTAS,
    items: items.map(item => ({ ...item, contentHash: hashes.get(item.publicationNumber)! })),
    syntheticSanityCheck: {
      note: "The SYNTHETIC fixtures are a sanity check only. They are never part of the dataset or the metrics.",
      sourceIds: syntheticTenders.map((t) => t.sourceId),
    },
    recordsFile: path.basename(recordsFile(version, DIR)),
  };
  mkdirSync(DIR, { recursive: true });
  // Archive first: it refuses when a record is missing, so no half-written version is left behind.
  await writeArchive(db, def);
  writeFileSync(datasetFile(version, DIR), `${JSON.stringify(def, null, 2)}\n`, { flag: "wx" });
  console.log(`Saved ${rel(datasetFile(version, DIR))} (new version ${version}). Pool: ${pool.length} notices, strata in pool:`, poolCounts);
  return def;
}

async function apply(db: PrismaClient, def: DatasetDefinition) {
  const version = def.datasetVersion;
  const tenders = await db.tender.findMany({
    where: { source: "TED", dataCategory: "REAL_PUBLIC", sourceId: { in: def.items.map((i) => i.publicationNumber) } },
    select: { id: true, sourceId: true, contentHash: true },
  });
  const idByPub = new Map(tenders.map((t) => [t.sourceId, t.id]));
  const missing = def.items.filter((i) => !idByPub.has(i.publicationNumber)).map((i) => i.publicationNumber);
  if (missing.length) {
    throw new Refused(
      `${missing.length} notice(s) of ${version} are not in this database: ${missing.join(", ")}. ` +
        "Nothing was written. Restore them with --from-archive (or import them with npm run import:ted).",
    );
  }
  const hashes = new Map(tenders.map(t => [t.sourceId, t.contentHash]));
  for (const item of def.items) {
    if (item.contentHash !== hashes.get(item.publicationNumber)) throw new Refused(`Content drift for ${item.publicationNumber}.`);
  }
  const suggestions = await buildSuggestions(db, tenders.map((t) => t.id), CATALOG);

  let created = 0, updated = 0, kept = 0;
  for (const item of def.items) {
    const tenderId = idByPub.get(item.publicationNumber)!;
    const s = suggestions.get(tenderId)!;
    // Rows belong to ONE version. Rows of other versions are never read or changed here.
    const existing = await db.evalLabel.findUnique({ where: { tenderId_datasetVersion: { tenderId, datasetVersion: version } } });
    if (!existing) {
      await db.evalLabel.create({ data: { tenderId, split: item.split, datasetVersion: version, ...suggestionFields(s) } });
      created++;
    } else if (existing.label === null && existing.firstLabel === null) {
      await db.evalLabel.update({ where: { id: existing.id }, data: { split: item.split, ...suggestionFields(s) } });
      updated++;
    } else {
      // A person already decided: keep the label and the suggestion it was compared with.
      if (existing.split !== item.split) await db.evalLabel.update({ where: { id: existing.id }, data: { split: item.split } });
      kept++;
    }
  }
  const removed = await db.evalLabel.deleteMany({
    where: { datasetVersion: version, tenderId: { notIn: [...idByPub.values()] }, label: null, firstLabel: null },
  });

  const rows = await db.evalLabel.findMany({ where: { datasetVersion: version }, include: { tender: { select: { sourceId: true } } } });
  const problems = validateMembership(def, rows.map((r) => ({ publicationNumber: r.tender.sourceId, split: r.split })));
  console.log(`EvalLabel rows of ${version}: ${created} created, ${updated} updated, ${kept} with a human label kept, ${removed.count} unlabelled leftovers removed.`);
  if (problems.length) {
    console.warn(`The ${version} rows still differ from the definition (labelled rows are never deleted): ${problems.join(" ")} eval:run will refuse until this is fixed.`);
    process.exitCode = 2;
  }

  console.log("\nComposition (stratum x split):");
  for (const stratum of STRATA) {
    const items = def.items.filter((i) => i.stratum === stratum);
    console.log(`  ${stratum.padEnd(28)} total ${items.length}  DEV ${items.filter((r) => r.split === "DEV").length}  TEST ${items.filter((r) => r.split === "TEST").length}`);
  }
  const counts: Record<string, number> = {};
  for (const s of suggestions.values()) counts[s.suggestedLabel] = (counts[s.suggestedLabel] ?? 0) + 1;
  console.log("Assistant suggestions (hidden until the first label is saved):", counts);
}

async function main() {
  const { values } = parseArgs({
    options: {
      rebuild: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      version: { type: "string" },
      "from-archive": { type: "boolean", default: false },
      "write-archive": { type: "boolean", default: false },
    },
  });
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }) });
  try {
    let def: DatasetDefinition;
    if (values.rebuild) {
      def = await rebuild(db, values.force);
    } else {
      const version = values.version ?? latestRealVersion(definitionVersions(DIR));
      const loaded = version ? loadDefinition(version, DIR) : null;
      if (!loaded) throw new Refused(`No dataset definition${version ? ` for ${version}` : ""} in ${DIR}. Use --rebuild to select one.`);
      def = loaded;
      console.log(`Using the saved dataset definition ${rel(datasetFile(def.datasetVersion, DIR))} (${def.items.length} notices).`);
      if (values["from-archive"]) await db.$transaction(tx => restoreFromArchive(tx, def));
      if (values["write-archive"]) await writeArchive(db, def);
    }
    await apply(db, def);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Refused ? `Refused: ${e.message}` : e);
  process.exitCode = e instanceof Refused ? 2 : 1;
});
