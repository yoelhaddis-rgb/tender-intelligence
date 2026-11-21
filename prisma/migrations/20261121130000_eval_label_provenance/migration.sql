ALTER TABLE EvalLabel ADD COLUMN firstLabelProvenance TEXT;
ALTER TABLE EvalLabel ADD COLUMN firstContentHash TEXT;
ALTER TABLE EvalLabel ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE EvalLabel ADD COLUMN labelChanges INTEGER NOT NULL DEFAULT 0;
-- Earlier clients did not send a displayed hash or enforce a blind first write.
UPDATE EvalLabel SET firstLabelProvenance = 'LEGACY_NOT_BLIND' WHERE label IS NOT NULL OR firstLabel IS NOT NULL;
-- Preserve historical runs, but keep the report from presenting old scoring as blind.
UPDATE EvalSnapshot SET status = 'LEGACY_COMPLETE' WHERE status = 'COMPLETE';
