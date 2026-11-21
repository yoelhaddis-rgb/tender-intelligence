ALTER TABLE EvalLabel ADD COLUMN firstEnglish TEXT;
ALTER TABLE EvalLabel ADD COLUMN firstReadOriginal BOOLEAN;
CREATE TABLE NoticeTranslation (
  tenderId TEXT NOT NULL REFERENCES Tender(id) ON DELETE CASCADE ON UPDATE CASCADE,
  sourceHash TEXT NOT NULL, title TEXT, description TEXT, model TEXT NOT NULL,
  PRIMARY KEY (tenderId, sourceHash)
);
