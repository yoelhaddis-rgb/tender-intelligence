-- DropIndex
DROP INDEX "EvalLabel_tenderId_key";

-- AlterTable
ALTER TABLE "EvalLabel" ADD COLUMN "firstLabel" TEXT;
ALTER TABLE "EvalLabel" ADD COLUMN "firstLabeledAt" DATETIME;
ALTER TABLE "EvalLabel" ADD COLUMN "labeledContentHash" TEXT;

-- CreateTable
CREATE TABLE "EvalSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "datasetVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "config" TEXT NOT NULL DEFAULT '{}',
    "labels" TEXT NOT NULL DEFAULT '[]',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EvalRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "snapshotId" TEXT,
    "method" TEXT NOT NULL,
    "config" TEXT NOT NULL,
    "datasetVersion" TEXT NOT NULL,
    "split" TEXT NOT NULL,
    "metrics" TEXT NOT NULL DEFAULT '{}',
    "results" TEXT NOT NULL DEFAULT '[]',
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costEur" REAL,
    "durationMs" INTEGER,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    CONSTRAINT "EvalRun_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "EvalSnapshot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EvalRun" ("config", "costEur", "datasetVersion", "durationMs", "finishedAt", "id", "inputTokens", "method", "metrics", "outputTokens", "results", "split", "startedAt") SELECT "config", "costEur", "datasetVersion", "durationMs", "finishedAt", "id", "inputTokens", "method", "metrics", "outputTokens", "results", "split", "startedAt" FROM "EvalRun";
DROP TABLE "EvalRun";
ALTER TABLE "new_EvalRun" RENAME TO "EvalRun";
CREATE INDEX "EvalRun_snapshotId_idx" ON "EvalRun"("snapshotId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "EvalSnapshot_datasetVersion_status_startedAt_idx" ON "EvalSnapshot"("datasetVersion", "status", "startedAt");

-- CreateIndex
CREATE INDEX "EvalLabel_datasetVersion_idx" ON "EvalLabel"("datasetVersion");

-- CreateIndex
CREATE UNIQUE INDEX "EvalLabel_tenderId_datasetVersion_key" ON "EvalLabel"("tenderId", "datasetVersion");

