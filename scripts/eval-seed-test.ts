/**
 * TEST DATA for the end-to-end tests of the evaluation pages. Never use it for results.
 *   npm run eval:seed-test -- --setup        -> 24 fake "E2E TEST" notices + unlabelled EvalLabel rows (dataset "e2e-test")
 *   npm run eval:seed-test -- --confirm-all  -> give every test notice a fake blind first label
 *   npm run eval:seed-test -- --cleanup      -> remove all test notices, labels, snapshots and runs again
 * Refuses to run unless EVAL_TEST_MODE=1 AND DATABASE_URL ends in "e2e.db".
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { CATALOG } from "../src/lib/catalog";
import { suggestionFields, type DatasetDefinition } from "../src/lib/evaluation/build";
import { datasetFile, TEST_DATASET_DIR } from "../src/lib/evaluation/definition";
import { TEST_DATASET } from "../src/lib/evaluation/run-types";
import { suggestLabel } from "../src/lib/evaluation/suggest";
import { testSeedAllowed } from "../src/lib/evaluation/test-guard";

const SOURCE = "E2E_TEST";

/** Made-up notices with the label a fake labeler gives them. NOT real tenders. */
const TEMPLATES: { title: string; text: string; label: "WORTH_REVIEWING" | "NOT_RELEVANT" | "UNSURE" }[] = [
  { title: "Kläranlage: Membranbelebungsanlage", text: "Erweiterung der Kläranlage um eine Membranbelebungsanlage mit Ultrafiltration.", label: "WORTH_REVIEWING" },
  { title: "Regenüberlaufbecken mit Abflussregler", text: "Neubau eines Regenüberlaufbeckens mit Abflussregler im Ablauf.", label: "WORTH_REVIEWING" },
  { title: "Hochwasserschutzwand", text: "Bau einer Hochwasserschutzwand mit mobilen Dammbalken.", label: "WORTH_REVIEWING" },
  { title: "Rückstauklappe im Auslaufbauwerk", text: "Einbau einer Rückstauklappe im Auslaufbauwerk eines Regenwasserkanals.", label: "WORTH_REVIEWING" },
  { title: "Stauraumkanal mit Drosselorgan", text: "Bau eines Stauraumkanals mit Drosselorgan zur Begrenzung des Weiterlaufs.", label: "WORTH_REVIEWING" },
  { title: "Schulmöbel", text: "Lieferung von Tischen und Stühlen für eine Grundschule.", label: "NOT_RELEVANT" },
  { title: "Elektroinstallation", text: "Elektroinstallation und Beleuchtung im Verwaltungsgebäude.", label: "NOT_RELEVANT" },
  { title: "Laborvakuumpumpe", text: "Lieferung einer Vakuumpumpe für das chemische Labor der Universität.", label: "NOT_RELEVANT" },
  { title: "Kantinenküche mit Fettabscheider", text: "Umbau einer Kantinenküche inklusive Fettabscheider nach DIN EN 1825.", label: "NOT_RELEVANT" },
  { title: "Straßenreinigung", text: "Maschinelle Reinigung von Straßen und Plätzen.", label: "NOT_RELEVANT" },
  { title: "Heizungsanlage", text: "Erneuerung der Heizungsanlage im Rathaus.", label: "NOT_RELEVANT" },
  { title: "Unklare Leistung", text: "Leistungen gemäß Leistungsverzeichnis.", label: "UNSURE" },
];

function guard() {
  const verdict = testSeedAllowed(process.env);
  if (!verdict.ok) {
    console.error(`Refused: ${verdict.reason} Test data must never enter the real dataset.`);
    process.exit(2);
  }
}

const DEF_FILE = datasetFile(TEST_DATASET, TEST_DATASET_DIR);

async function cleanup(db: PrismaClient) {
  await db.evalSnapshot.deleteMany({ where: { datasetVersion: TEST_DATASET } });
  await db.evalRun.deleteMany({ where: { datasetVersion: TEST_DATASET } });
  await db.evalLabel.deleteMany({ where: { datasetVersion: TEST_DATASET } });
  await db.tender.deleteMany({ where: { source: SOURCE } });
  rmSync(DEF_FILE, { force: true });
}

async function main() {
  guard();
  const mode = process.argv.find((a) => a.startsWith("--")) ?? "--setup";
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }) });
  try {
    if (mode === "--cleanup") {
      await cleanup(db);
      console.log("Removed the e2e evaluation test data.");
      return;
    }
    if (mode === "--setup") {
      await cleanup(db);
      const items: DatasetDefinition["items"] = [];
      for (const split of ["DEV", "TEST"] as const) {
        for (const [i, t] of TEMPLATES.entries()) {
          const title = `E2E TEST ${split} ${String(i + 1).padStart(2, "0")} – ${t.title}`;
          const analysisText = `${title}\n\n${t.text}`;
          const sourceId = `E2E-${split}-${i + 1}`;
          const tender = await db.tender.create({
            data: {
              source: SOURCE, sourceId, dataCategory: "SYNTHETIC", title, description: t.text,
              buyerName: "E2E test buyer (fake)", buyerCountry: "DE", cpvCodes: JSON.stringify(["45232400"]), noticeType: "Test data",
              language: "de", analysisText, contentHash: createHash("sha256").update(analysisText).digest("hex"),
              rawJson: JSON.stringify({ testData: true }),
            },
          });
          const s = suggestLabel({ title, text: analysisText }, CATALOG);
          await db.evalLabel.create({ data: { tenderId: tender.id, split, datasetVersion: TEST_DATASET, ...suggestionFields(s) } });
          items.push({ contentHash: tender.contentHash, publicationNumber: sourceId, title, split, stratum: "AMBIGUOUS", reason: "Fake e2e test notice" });
        }
      }
      const def: DatasetDefinition = {
        datasetVersion: TEST_DATASET, createdAt: new Date().toISOString(), seed: "e2e", sampling: "Fake test data.", biasWarning: "Fake test data.",
        pool: { description: "Fake test data.", size: items.length, strata: { LIKELY_RELEVANT: 0, CLEARLY_IRRELEVANT_LOOKING: 0, AMBIGUOUS: items.length } },
        quotas: { LIKELY_RELEVANT: 0, CLEARLY_IRRELEVANT_LOOKING: 0, AMBIGUOUS: items.length },
        items, syntheticSanityCheck: { note: "Fake test data.", sourceIds: [] },
      };
      mkdirSync(path.dirname(DEF_FILE), { recursive: true });
      writeFileSync(DEF_FILE, JSON.stringify(def, null, 2));
      console.log(`Created ${TEMPLATES.length * 2} e2e test notices (dataset ${TEST_DATASET}).`);
      return;
    }
    if (mode === "--confirm-all") {
      const rows = await db.evalLabel.findMany({ where: { datasetVersion: TEST_DATASET }, include: { tender: true } });
      const now = new Date();
      for (const r of rows) {
        const i = Number(r.tender.sourceId.split("-").pop()) - 1;
        const label = TEMPLATES[i].label;
        await db.evalLabel.update({
          where: { id: r.id },
          data: {
            label, firstLabelProvenance: "BLIND", firstContentHash: r.tender.contentHash, firstLabel: label, firstLabeledAt: now, labeledAt: now, reviewStatus: "CONFIRMED",
            labeledContentHash: r.tender.contentHash, labeler: "E2E test (fake)", note: "Fake test label.",
          },
        });
      }
      console.log(`Gave ${rows.length} test notices a fake confirmed label.`);
      return;
    }
    throw new Error(`Unknown option ${mode}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
