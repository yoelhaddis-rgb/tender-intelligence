import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import type { DatasetDefinition } from "@/lib/evaluation/build";
import { datasetFile, recordsFile, toArchivedRecord, type ArchivedRecord } from "@/lib/evaluation/definition";

/** A fresh, migrated SQLite database in a temp folder (never prisma/dev.db). TEST DATA ONLY. */
export function createEvalTestDb(prefix: string) {
  const dir = mkdtempSync(path.join(tmpdir(), `${prefix}-`));
  const url = `file:${path.join(dir, "test.db")}`;
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  return {
    dir,
    url,
    db,
    async close() {
      await db.$disconnect();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/** Made-up notices (NOT real tenders): even index = relevant wording, odd = unrelated wording. */
export function fakeNotice(split: "DEV" | "TEST", i: number) {
  const relevant = i % 2 === 0;
  const text = relevant
    ? `Neubau Regenüberlaufbecken ${split} ${i} mit Drosselschacht und Abwasserpumpe.`
    : `Lieferung von Büromöbeln ${split} ${i} für die Verwaltung.`;
  return { sourceId: `${split === "DEV" ? 100 : 200}${String(i).padStart(3, "0")}-2026`, title: `Fake ${split} ${i}`, text, relevant };
}

/**
 * Seed `perSplit` fake notices per split for one dataset version, with blind first labels bound to the
 * current text, and write the matching definition file into `dir`.
 */
export async function seedDataset(db: PrismaClient, dir: string, version = "v1", perSplit = 12) {
  const items: DatasetDefinition["items"] = [];
  const records: ArchivedRecord[] = [];
  const ids: Record<string, string> = {};
  for (const split of ["DEV", "TEST"] as const) {
    for (let i = 0; i < perSplit; i++) {
      const n = fakeNotice(split, i);
      const tender = await db.tender.upsert({
        where: { source_sourceId: { source: "TED", sourceId: n.sourceId } },
        update: {},
        create: {
          source: "TED", sourceId: n.sourceId, dataCategory: "REAL_PUBLIC", title: n.title, description: n.text,
          analysisText: n.text, contentHash: hash(n.text), cpvCodes: "[]",
        },
      });
      records.push(toArchivedRecord(tender));
      ids[n.sourceId] = tender.id;
      const label = n.relevant ? "WORTH_REVIEWING" : "NOT_RELEVANT";
      await db.evalLabel.create({
        data: {
          tenderId: tender.id, split, datasetVersion: version, suggestedLabel: label, rationale: "Fake hint.", evidence: "[]",
          label, firstLabelProvenance: "BLIND", firstContentHash: tender.contentHash, firstLabel: label, reviewStatus: "CONFIRMED", labeler: "Unit test (fake)", labeledAt: new Date(),
          labeledContentHash: hash(n.text),
        },
      });
      items.push({ contentHash: tender.contentHash, publicationNumber: n.sourceId, title: n.title, split, stratum: "AMBIGUOUS", reason: "Fake" });
    }
  }
  const def = { datasetVersion: version, items } as DatasetDefinition;
  writeFileSync(datasetFile(version, dir), JSON.stringify(def));
  writeFileSync(recordsFile(version, dir), JSON.stringify({ datasetVersion: version, records }));
  return { ids, def };
}
