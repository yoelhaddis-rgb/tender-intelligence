import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { createFixtureFetch } from "@/lib/ingestion/ted/fixture";
import { previewTedImport, runTedImport } from "@/lib/ingestion/ted/import";

const fast = { sleep: async () => {}, backoffMs: 0, pageDelayMs: 0 };
const fixtureClient = { ...fast, fetchImpl: createFixtureFetch() };

let dir: string;
let db: PrismaClient;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ted-import-test-"));
  const url = `file:${path.join(dir, "test.db")}`;
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
});

afterAll(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.tender.deleteMany({});
  await db.importBatch.deleteMany({});
});

describe("TED import (fixture data, temp database)", () => {
  it("creates one tender per notice and records the batch", async () => {
    const summary = await runTedImport({ maxResults: 100 }, db, { client: fixtureClient });
    expect(summary).toMatchObject({ status: "DONE", fetched: 9, created: 9, duplicates: 0, updated: 0, errors: [] });
    expect(await db.tender.count({ where: { source: "TED" } })).toBe(9);

    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: summary.batchId! } });
    expect(batch).toMatchObject({ source: "TED", status: "DONE", created: 9, fetched: 9, requestedMax: 100 });
    expect(batch.finishedAt).not.toBeNull();
    expect(JSON.parse(batch.query).scope.countries).toContain("DEU");

    const tender = await db.tender.findUniqueOrThrow({ where: { source_sourceId: { source: "TED", sourceId: "806435-2026" } } });
    expect(tender.dataCategory).toBe("REAL_PUBLIC");
    expect(tender.importBatchId).toBe(batch.id);
    expect(tender.sourceUrl).toBe("https://ted.europa.eu/en/notice/-/detail/806435-2026");
    expect(JSON.parse(tender.cpvCodes)).toEqual(["45252100"]);
    expect(tender.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(tender.rawJson!)["publication-number"]).toBe("806435-2026");
  });

  it("a second import of the same notices creates nothing and counts duplicates", async () => {
    await runTedImport({}, db, { client: fixtureClient });
    const second = await runTedImport({}, db, { client: fixtureClient });
    expect(second).toMatchObject({ status: "DONE", created: 0, duplicates: 9, updated: 0 });
    expect(await db.tender.count()).toBe(9);
    expect(await db.importBatch.count()).toBe(2);
  });

  it("respects maxResults", async () => {
    const summary = await runTedImport({ maxResults: 4 }, db, { client: fixtureClient });
    expect(summary.created).toBe(4);
  });

  it("refreshes the text when the content changed, keeps the tender id and counts it as updated", async () => {
    await runTedImport({}, db, { client: fixtureClient });
    const before = await db.tender.findUniqueOrThrow({ where: { source_sourceId: { source: "TED", sourceId: "804030-2026" } } });
    await db.tender.update({ where: { id: before.id }, data: { description: "old text", contentHash: "old" } });

    const second = await runTedImport({}, db, { client: fixtureClient });
    expect(second).toMatchObject({ created: 0, duplicates: 9, updated: 1 });
    const after = await db.tender.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.description).toBe(before.description);
    expect(after.contentHash).toBe(before.contentHash);
    expect(JSON.parse((await db.importBatch.findUniqueOrThrow({ where: { id: second.batchId! } })).query).updated).toBe(1);
  });

  it("never touches synthetic tenders or other sources", async () => {
    await db.tender.create({
      data: { source: "SYNTHETIC", sourceId: "SYN-001", dataCategory: "SYNTHETIC", title: "Example", contentHash: "x" },
    });
    await runTedImport({}, db, { client: fixtureClient });
    expect(await db.tender.count({ where: { source: "SYNTHETIC" } })).toBe(1);
  });

  it("records an error per bad notice without failing the batch", async () => {
    const good = { "publication-number": "111111-2026", "title-proc": { eng: "Good one" } };
    const noTitle = { "publication-number": "222222-2026" };
    const bad = { "publication-number": "nope" };
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ notices: [good, noTitle, bad], totalNoticeCount: 3 }), { status: 200 })) as typeof fetch;
    const summary = await runTedImport({}, db, { client: { ...fast, fetchImpl } });
    expect(summary.status).toBe("PARTIAL");
    expect(summary.created).toBe(1);
    expect(summary.errors).toHaveLength(2);
    expect(summary.errors.join(" ")).toContain("222222-2026");
    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: summary.batchId! } });
    expect(batch.status).toBe("PARTIAL");
    expect(JSON.parse(batch.errors)).toHaveLength(2);
  });

  it("saves a FAILED batch and leaves existing data alone when TED is unreachable", async () => {
    await runTedImport({}, db, { client: fixtureClient });
    const fetchImpl = (async () => new Response("{}", { status: 503 })) as typeof fetch;
    const summary = await runTedImport({}, db, { client: { ...fast, fetchImpl } });
    expect(summary.status).toBe("FAILED");
    expect(summary.failure).toBe("unreachable");
    expect(summary.message).toBe("TED did not respond. Your existing tenders are safe. Try again later.");
    expect(await db.tender.count()).toBe(9);
    const batch = await db.importBatch.findUniqueOrThrow({ where: { id: summary.batchId! } });
    expect(batch.status).toBe("FAILED");
    expect(batch.finishedAt).not.toBeNull();
    expect(JSON.parse(batch.errors)[0]).toContain("503");
  });

  it("saves a FAILED batch on a timeout", async () => {
    const fetchImpl = ((_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener("abort", () => rej(init.signal?.reason)))) as typeof fetch;
    const summary = await runTedImport({}, db, { client: { ...fast, timeoutMs: 20, fetchImpl } });
    expect(summary.status).toBe("FAILED");
    expect(summary.failure).toBe("unreachable");
    expect((await db.importBatch.findUniqueOrThrow({ where: { id: summary.batchId! } })).status).toBe("FAILED");
  });

  it("only saves the notices named in onlyIds", async () => {
    const summary = await runTedImport({}, db, { client: fixtureClient, onlyIds: ["806435-2026", "not-an-id"] });
    expect(summary.created).toBe(1);
  });
});

describe("TED preview", () => {
  it("saves nothing and marks new, imported and changed notices", async () => {
    const first = await previewTedImport({}, db, { client: fixtureClient });
    expect(first.items).toHaveLength(9);
    expect(first.items.every((i) => i.status === "new")).toBe(true);
    expect(await db.tender.count()).toBe(0);
    expect(await db.importBatch.count()).toBe(0);

    await runTedImport({}, db, { client: fixtureClient });
    await db.tender.update({
      where: { source_sourceId: { source: "TED", sourceId: "804030-2026" } },
      data: { contentHash: "changed" },
    });
    const second = await previewTedImport({}, db, { client: fixtureClient });
    expect(second.items.filter((i) => i.status === "imported")).toHaveLength(8);
    expect(second.items.find((i) => i.sourceId === "804030-2026")?.status).toBe("changed");
  });

  it("returns the friendly message when TED is down", async () => {
    const fetchImpl = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const preview = await previewTedImport({}, db, { client: { ...fast, fetchImpl } });
    expect(preview.failure).toBe("unreachable");
    expect(preview.message).toContain("TED did not respond");
    expect(preview.items).toEqual([]);
  });
});
