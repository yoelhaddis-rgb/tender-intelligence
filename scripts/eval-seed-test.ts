/**
 * TEST DATA for the end-to-end tests of the evaluation pages. Never use it for results.
 *   npm run eval:seed-test -- --setup        -> 24 fake "E2E TEST" notices + unlabelled EvalLabel rows (dataset "e2e-test")
 *   npm run eval:seed-test -- --confirm-all  -> give every test notice a fake CONFIRMED/CHANGED label
 *   npm run eval:seed-test -- --cleanup      -> remove all test notices, labels and runs again
 * Refuses to run unless DATABASE_URL points to the e2e database.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { CATALOG } from "../src/lib/catalog";
import { suggestionFields } from "../src/lib/evaluation/build";
import { reviewStatusFor } from "../src/lib/evaluation/schema";
import { suggestLabel } from "../src/lib/evaluation/suggest";

export const TEST_DATASET = "e2e-test";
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
  const url = process.env.DATABASE_URL ?? "";
  if (!/e2e/.test(url)) {
    console.error(`Refused: DATABASE_URL (${url || "not set"}) is not the e2e database. Test data must never enter the real dataset.`);
    process.exit(2);
  }
}

async function cleanup(db: PrismaClient) {
  await db.evalRun.deleteMany({ where: { datasetVersion: TEST_DATASET } });
  await db.evalLabel.deleteMany({ where: { datasetVersion: TEST_DATASET } });
  await db.tender.deleteMany({ where: { source: SOURCE } });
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
      for (const split of ["DEV", "TEST"] as const) {
        for (const [i, t] of TEMPLATES.entries()) {
          const title = `E2E TEST ${split} ${String(i + 1).padStart(2, "0")} – ${t.title}`;
          const analysisText = `${title}\n\n${t.text}`;
          const tender = await db.tender.create({
            data: {
              source: SOURCE, sourceId: `E2E-${split}-${i + 1}`, dataCategory: "SYNTHETIC", title, description: t.text,
              buyerName: "E2E test buyer (fake)", buyerCountry: "DE", cpvCodes: JSON.stringify(["45232400"]), noticeType: "Test data",
              language: "de", analysisText, contentHash: createHash("sha256").update(analysisText).digest("hex"),
              rawJson: JSON.stringify({ testData: true }),
            },
          });
          const s = suggestLabel({ title, text: analysisText }, CATALOG);
          await db.evalLabel.create({ data: { tenderId: tender.id, split, datasetVersion: TEST_DATASET, ...suggestionFields(s) } });
        }
      }
      console.log(`Created ${TEMPLATES.length * 2} e2e test notices (dataset ${TEST_DATASET}).`);
      return;
    }
    if (mode === "--confirm-all") {
      const rows = await db.evalLabel.findMany({ where: { datasetVersion: TEST_DATASET }, include: { tender: true } });
      for (const r of rows) {
        const i = Number(r.tender.sourceId.split("-").pop()) - 1;
        const label = TEMPLATES[i].label;
        await db.evalLabel.update({
          where: { id: r.id },
          data: { label, labeler: "E2E test (fake)", labeledAt: new Date(), reviewStatus: reviewStatusFor(label, r.suggestedLabel), note: "Fake test label." },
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
