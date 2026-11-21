import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { DatasetDefinition } from "@/lib/evaluation/build";
import { createEvalTestDb } from "../support/eval-db";

// Runs scripts/eval-build-dataset.ts against a temp database and a temp dataset folder (never src/fixtures, never dev.db).
let t: ReturnType<typeof createEvalTestDb>;
let db: PrismaClient;
let dir: string;

function build(...args: string[]) {
  return spawnSync("npx", ["tsx", "scripts/eval-build-dataset.ts", ...args], {
    env: { ...process.env, DATABASE_URL: t.url, EVAL_DATASET_DIR: dir },
    encoding: "utf8",
  });
}

beforeAll(() => {
  t = createEvalTestDb("eval-build-test");
  db = t.db;
  dir = path.join(t.dir, "eval");
  mkdirSync(dir);
  for (const f of ["dataset-v1.json", "dataset-v1-records.json"]) copyFileSync(path.join("src/fixtures/eval", f), path.join(dir, f));
});

afterAll(async () => {
  await t.close();
});

describe("eval:build-dataset", { timeout: 60_000 }, () => {
  it("finding 8: refuses an incomplete build and writes nothing", async () => {
    const r = build();
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/48 notice\(s\) of v1 are not in this database/);
    expect(await db.evalLabel.count()).toBe(0);
  });

  it("finding 8: restores the exact records from the archive and applies v1", async () => {
    const r = build("--from-archive");
    expect(r.status, r.stderr).toBe(0);
    const archive = JSON.parse(readFileSync(path.join(dir, "dataset-v1-records.json"), "utf8")) as { records: { publicationNumber: string; contentHash: string; rawJson: string }[] };
    const tenders = await db.tender.findMany({ select: { sourceId: true, contentHash: true, rawJson: true } });
    expect(tenders).toHaveLength(48);
    for (const rec of archive.records) {
      const tender = tenders.find((x) => x.sourceId === rec.publicationNumber)!;
      expect(tender.contentHash).toBe(rec.contentHash);
      expect(tender.rawJson).toBe(rec.rawJson);
    }
    expect(await db.evalLabel.count({ where: { datasetVersion: "v1" } })).toBe(48);
  });

  it("refuses archive replacement and restore into a drifted database", async () => {
    const file = path.join(dir, "dataset-v1-records.json");
    const original = readFileSync(file, "utf8");
    expect(build("--write-archive").status).toBe(2);
    expect(readFileSync(file, "utf8")).toBe(original);
    const tender = await db.tender.findFirstOrThrow();
    await db.tender.update({ where: { id: tender.id }, data: { contentHash: "changed" } });
    expect(build("--from-archive").stderr).toMatch(/Content drift/);
    await db.tender.update({ where: { id: tender.id }, data: { contentHash: tender.contentHash } });
  });

  it("finding 5: --rebuild is refused with human labels, and --force makes a NEW version without touching v1", async () => {
    const one = await db.evalLabel.findFirstOrThrow({ where: { datasetVersion: "v1" } });
    await db.evalLabel.update({ where: { id: one.id }, data: { label: "UNSURE", firstLabel: "UNSURE", reviewStatus: "CONFIRMED" } });

    const refused = build("--rebuild");
    expect(refused.status).toBe(2);
    expect(existsSync(path.join(dir, "dataset-v2.json"))).toBe(false);

    const v2 = build("--rebuild", "--force");
    expect(v2.status, v2.stderr).toBe(0);
    const def = JSON.parse(readFileSync(path.join(dir, "dataset-v2.json"), "utf8")) as DatasetDefinition;
    expect(def.datasetVersion).toBe("v2");
    expect(existsSync(path.join(dir, "dataset-v2-records.json"))).toBe(true);
    expect(await db.evalLabel.count({ where: { datasetVersion: "v2" } })).toBe(def.items.length);
    // v1 is untouched, including the human label.
    expect(await db.evalLabel.count({ where: { datasetVersion: "v1" } })).toBe(48);
    expect((await db.evalLabel.findUniqueOrThrow({ where: { id: one.id } })).label).toBe("UNSURE");

    const v3 = build("--rebuild", "--force");
    expect(v3.status, v3.stderr).toBe(0);
    expect(existsSync(path.join(dir, "dataset-v3.json"))).toBe(true);
  });
});
