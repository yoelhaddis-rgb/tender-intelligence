import "server-only";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * On Vercel (the read-only online demo) the app folder cannot be written to, so SQLite gets a fresh
 * copy of the bundled demo database in /tmp. The demo never saves anything (see src/lib/demo.ts).
 */
function databaseUrl(): string {
  if (process.env.VERCEL) {
    const copy = "/tmp/wti-demo.sqlite";
    if (!existsSync(copy)) copyFileSync(join(process.cwd(), "prisma/demo/demo.sqlite"), copy);
    return `file:${copy}`;
  }
  return process.env.DATABASE_URL ?? "file:./prisma/dev.db";
}

function createClient(): PrismaClient {
  const url = databaseUrl();
  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}

/** Single Prisma client per server process (avoids too many connections in dev). */
export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
