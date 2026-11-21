-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EvalLabel" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenderId" TEXT NOT NULL,
    "split" TEXT NOT NULL,
    "label" TEXT,
    "suggestedLabel" TEXT,
    "rationale" TEXT NOT NULL DEFAULT '',
    "evidence" TEXT NOT NULL DEFAULT '[]',
    "labeler" TEXT,
    "reviewStatus" TEXT NOT NULL DEFAULT 'SUGGESTED',
    "note" TEXT NOT NULL DEFAULT '',
    "datasetVersion" TEXT NOT NULL DEFAULT 'v1',
    "suggestionVersion" TEXT,
    "labeledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvalLabel_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EvalLabel" ("createdAt", "evidence", "id", "label", "labeledAt", "labeler", "rationale", "reviewStatus", "split", "suggestedLabel", "tenderId") SELECT "createdAt", "evidence", "id", "label", "labeledAt", "labeler", "rationale", "reviewStatus", "split", "suggestedLabel", "tenderId" FROM "EvalLabel";
DROP TABLE "EvalLabel";
ALTER TABLE "new_EvalLabel" RENAME TO "EvalLabel";
CREATE UNIQUE INDEX "EvalLabel_tenderId_key" ON "EvalLabel"("tenderId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
