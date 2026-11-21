/**
 * Import public tenders from TED into the local database.
 *   npm run import:ted -- --max 60 --days 180
 * Options: --max N (1-500, default 60)  --days N (1-365, default 180)  --countries DEU,NLD  --cpv 45232,904
 * With TED_FIXTURE_MODE=1 the saved fixture files are used instead of the live API.
 */
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { tedClientOptionsFromEnv } from "../src/lib/ingestion/ted/fixture";
import { runTedImport } from "../src/lib/ingestion/ted/import";
import { parseScope, ScopeError, type TedScopeInput } from "../src/lib/ingestion/ted/query";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function list(value: string | undefined): string[] | undefined {
  return value ? value.split(",").map((v) => v.trim()).filter(Boolean) : undefined;
}

async function main() {
  const input: TedScopeInput = {};
  if (arg("max")) input.maxResults = Number(arg("max"));
  if (arg("days")) input.daysBack = Number(arg("days"));
  if (arg("countries")) input.countries = list(arg("countries"));
  if (arg("cpv")) input.cpvPrefixes = list(arg("cpv"));

  let scope;
  try {
    scope = parseScope(input);
  } catch (error) {
    console.error(error instanceof ScopeError ? `Invalid options: ${error.message}` : error);
    process.exitCode = 2;
    return;
  }

  const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    console.log(`Importing from TED: up to ${scope.maxResults} notices, last ${scope.daysBack} days...`);
    const s = await runTedImport(scope, db, { client: tedClientOptionsFromEnv() });
    console.log(`Status:            ${s.status}`);
    console.log(`In scope at TED:   ${s.totalInScope ?? "unknown"}`);
    console.log(`Fetched:           ${s.fetched}`);
    console.log(`Created:           ${s.created}`);
    console.log(`Duplicates:        ${s.duplicates} (of which updated: ${s.updated})`);
    console.log(`Errors:            ${s.errors.length}`);
    console.log(`With deadline:     ${s.withDeadline}`);
    console.log(`With value:        ${s.withValue}`);
    console.log(`With description:  ${s.withDescription} (truncated: ${s.truncatedDescriptions})`);
    if (s.message) console.log(`Message:           ${s.message}`);
    for (const error of s.errors.slice(0, 10)) console.log(`  - ${error}`);
    if (s.status === "FAILED") process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
