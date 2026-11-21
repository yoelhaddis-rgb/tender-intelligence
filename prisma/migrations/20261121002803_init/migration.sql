-- CreateTable
CREATE TABLE "Tender" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dataCategory" TEXT NOT NULL DEFAULT 'REAL_PUBLIC',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "buyerName" TEXT,
    "buyerCountry" TEXT,
    "cpvCodes" TEXT NOT NULL DEFAULT '[]',
    "noticeType" TEXT,
    "language" TEXT,
    "publicationDate" DATETIME,
    "deadline" DATETIME,
    "estimatedValue" REAL,
    "currency" TEXT,
    "sourceUrl" TEXT,
    "analysisText" TEXT NOT NULL DEFAULT '',
    "contentHash" TEXT NOT NULL,
    "rawJson" TEXT,
    "importBatchId" TEXT,
    "importedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tender_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "query" TEXT NOT NULL DEFAULT '{}',
    "requestedMax" INTEGER NOT NULL DEFAULT 0,
    "fetched" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "errors" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME
);

-- CreateTable
CREATE TABLE "Analysis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenderId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "promptVersion" TEXT,
    "catalogVersion" TEXT,
    "sourceHash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" TEXT,
    "opportunityType" TEXT,
    "suggestedBrand" TEXT,
    "output" TEXT NOT NULL DEFAULT '{}',
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costEur" REAL,
    "rateSource" TEXT,
    "durationMs" INTEGER,
    "errorMessage" TEXT,
    "isRecorded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Analysis_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ReviewDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenderId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "reviewer" TEXT NOT NULL DEFAULT 'Prototype user',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReviewDecision_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EvalLabel" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenderId" TEXT NOT NULL,
    "split" TEXT NOT NULL,
    "label" TEXT,
    "suggestedLabel" TEXT,
    "rationale" TEXT NOT NULL DEFAULT '',
    "evidence" TEXT NOT NULL DEFAULT '[]',
    "labeler" TEXT,
    "reviewStatus" TEXT NOT NULL DEFAULT 'SUGGESTED',
    "labeledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvalLabel_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EvalRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "finishedAt" DATETIME
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "Tender_publicationDate_idx" ON "Tender"("publicationDate");

-- CreateIndex
CREATE INDEX "Tender_deadline_idx" ON "Tender"("deadline");

-- CreateIndex
CREATE UNIQUE INDEX "Tender_source_sourceId_key" ON "Tender"("source", "sourceId");

-- CreateIndex
CREATE INDEX "Analysis_tenderId_createdAt_idx" ON "Analysis"("tenderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Analysis_tenderId_method_model_promptVersion_sourceHash_key" ON "Analysis"("tenderId", "method", "model", "promptVersion", "sourceHash");

-- CreateIndex
CREATE INDEX "ReviewDecision_tenderId_createdAt_idx" ON "ReviewDecision"("tenderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EvalLabel_tenderId_key" ON "EvalLabel"("tenderId");
