import "server-only";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { join } from "node:path";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * On Vercel (the read-only online demo) the app opens the bundled demo database read-only.
 * It must exist; nothing is ever written there (see src/lib/demo.ts).
 */
function createAdapter(): PrismaBetterSqlite3 {
  if (process.env.VERCEL) {
    const file = join(process.cwd(), "prisma/demo/demo.sqlite");
    return new PrismaBetterSqlite3({ url: `file:${file}`, readonly: true, fileMustExist: true });
  }
  return new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" });
}

function createClient(): PrismaClient {
  const adapter = createAdapter();
  return new PrismaClient({ adapter });
}

/** Single Prisma client per server process (avoids too many connections in dev). */
export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
