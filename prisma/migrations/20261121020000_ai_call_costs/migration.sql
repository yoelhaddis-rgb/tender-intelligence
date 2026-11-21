CREATE TABLE AiCall (
  id TEXT NOT NULL PRIMARY KEY, tenderId TEXT NOT NULL, analysisKey TEXT NOT NULL,
  provider TEXT NOT NULL, model TEXT NOT NULL, attempt INTEGER NOT NULL,
  status TEXT NOT NULL, reservedEur REAL NOT NULL, costEur REAL NOT NULL DEFAULT 0,
  paidEquivalentEur REAL, inputTokens INTEGER, outputTokens INTEGER, durationMs INTEGER,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, settledAt DATETIME
);
INSERT INTO AiCall (id, tenderId, analysisKey, provider, model, attempt, status, reservedEur,
                    costEur, inputTokens, outputTokens, durationMs, createdAt, settledAt)
SELECT 'legacy:' || id, tenderId, id, COALESCE(provider, 'unknown'), COALESCE(model, 'unknown'),
       0, 'SETTLED', 0, costEur, inputTokens, outputTokens, durationMs, createdAt, createdAt
FROM Analysis WHERE costEur > 0;
