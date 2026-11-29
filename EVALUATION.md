# Evaluation (FBB-102)

How well do three screening methods find the TED notices that Wilo Martin or Wilo Steinhardt should review?
This page explains the method. **There are no results yet**: results exist only after a person has labelled the
dataset and a real run has been made.

## 1. What we measure, in plain words

For a sales engineer two things matter most:

1. **Missed opportunities**: relevant notices the method did *not* flag (false negatives). Shown as "Found 9 of 10 relevant tenders".
2. **Notices a person still has to read**: everything the method flags (true + false positives). Shown as "You would read 14 of 24 notices".

Then the standard numbers:

| Number | Meaning | Formula |
|---|---|---|
| Recall | Share of relevant notices that were found | TP / (TP + FN) |
| Precision | Share of flagged notices that were really relevant | TP / (TP + FP) |
| F1 | One number that balances recall and precision | 2·TP / (2·TP + FP + FN) |
| 95% range | Wilson score interval for recall and precision. With ~24 notices the range is wide; take it seriously. | see `src/lib/evaluation/metrics.ts` |

When a denominator is 0 (for example the method flagged nothing), the number is **"Not defined"** with a reason, never 0 or 100%.
Every number on `/evaluation` states its `n`. Notices labelled *Unsure* are left out and counted separately.

## 2. Dataset (version `v1`)

- **Source:** 250 real TED contract notices, imported with `npm run import:ted -- --max 250 --days 180` on 2026-11-21
  (default scope: DE, NL, AT, BE, CH, LU; CPV families 45232, 45252, 42122, 904, 4524). One TED request.
- **Size:** 48 notices, fixed in [`src/fixtures/eval/dataset-v1.json`](src/fixtures/eval/dataset-v1.json) (publication numbers, split, stratum, selection reason).
- **Exact input records:** [`src/fixtures/eval/dataset-v1-records.json`](src/fixtures/eval/dataset-v1-records.json) holds the
  48 notices exactly as they were in the database used for the set (normalised fields, `analysisText`, `contentHash`
  and the raw TED record; public TED data, about 0.7 MB). Archived on 2026-11-21 from that database. A unit test checks
  that every v1 notice is in it once and that each `contentHash` is the SHA-256 of its text.
- **Privacy check (2026-11-29):** before the repo was prepared for sharing, `prisma/demo/demo.sqlite` and `dataset-v1-records.json` were scanned for e-mail addresses, phone numbers and contact fields. None were found (the imported TED fields hold organisation names only), so nothing was redacted and the v1 hashes are unchanged.
- **Sampling: stratified, NOT random.** Each notice is put in one stratum by a transparent rule (`src/lib/evaluation/dataset.ts`):

| Stratum | Rule | In pool | Selected | DEV / TEST |
|---|---|---|---|---|
| Likely relevant | a specific capability term **and** field context (field word, core CPV code, or 2+ terms) | 53 | 20 | 10 / 10 |
| Clearly irrelevant-looking | no capability term, no field word, and CPV noise or no core CPV code. Each noise kind gets one place first: lab equipment / vacuum pumps, chemical toilets, school or building works, heating / electrical / sanitary services | 140 | 16 | 8 / 8 |
| Ambiguous | everything else: one generic term without context, only an abbreviation (e.g. BMA), only field words, or a core CPV code without any word | 57 | 12 | 6 / 6 |

  Core CPV codes: 45252… (wastewater plant works), 4523242… (sewage works), 452464… (flood prevention), 45232411, 45232400.
- **Order and split:** inside a stratum the notices are sorted by a seeded SHA-256 hash of the publication number
  (seed `wilo-tender-intelligence/eval/v1`); the first ones are taken. A second seeded hash splits each stratum half
  **DEV** (24, used only to choose the semantic threshold) and half **TEST** (24, the reported result).
  The same pool always gives the same dataset (unit test).
- **Bias (important):** the set holds far more likely-relevant notices than daily TED traffic. The case says
  3–5% of notices are relevant; this set was built to hold many more (the real share is known only after
  labelling). Therefore **precision and "notices to
  read" are much better here than in practice.** Recall is more transferable, but it is still a small sample and
  the strata were built with keyword terms, which can favour the keyword method.
- **Synthetic fixtures** (the 10 `SYN-…` demo tenders) are **never** in the dataset or the metrics. The runner
  drops every non-`REAL_PUBLIC` notice from dataset `v1`. They are listed in the dataset file only as a separate
  "synthetic sanity check".

## 3. Labels

- Enable labelling only on a private local instance with `LOCAL_EVAL_LABELING=1`. Bind that instance to loopback and keep the option unset on shared deployments.
- Rubric: [`docs/labelling-rubric.md`](docs/labelling-rubric.md). Labels: *Worth reviewing*, *Not relevant*, *Unsure*.
- An **assistant suggestion** is shown for each notice. It comes from a separate, transparent procedure
  (catalog terms + rubric, `src/lib/evaluation/suggest.ts`) and **never** from the LLM under test (unit-tested).
- **Blind first label.** The suggestion, its highlighted words and any button cue are hidden until the person has
  saved a first label for the notice ("Decide first; the word-based hint appears after you choose"). The server does
  not even send the suggestion to the browser before that (unit- and e2e-tested). The first label is stored for good in
  `EvalLabel.firstLabel` / `firstLabeledAt`. After the hint appears the person may change the label;
  `reviewStatus` is then **CHANGED** (differs from their own first label) or **CONFIRMED** (same as their first label).
  TEST scores, DEV threshold tuning and the error table use the first blind choice on the archived text.
  Each snapshot also records the latest choice and the number of later changes, including reversals.
  The report breaks down edited notices by split. Unsure first choices and legacy labels with unverified
  provenance are excluded. Earlier snapshots remain stored as historical results.
- **Fixed content.** Each version pins the SHA-256 hash of every notice in its manifest. Its archive is
  write-once. Restore into a clean database or build a new version if a TED import changes the text.
  Saving checks the displayed text hash and label revision together. Reload a stale card before deciding.
- The LLM and keyword predictions are hidden on the labelling page to avoid anchoring.
- `EvalLabel` keeps the assistant fields (`suggestedLabel`, `rationale`, `evidence`, `suggestionVersion`) apart from
  the human fields (`label`, `firstLabel`, `labeler`, `note`, `labeledAt`, `labeledContentHash`).

## 4. Methods

All methods predict *Worth reviewing* or *Not relevant*. Nothing is ever hidden or deleted by a prediction.

| Method | Rule | Variants |
|---|---|---|
| **Keyword search** (`src/lib/matching/keyword.ts`) | Worth reviewing if any capability term (synonym or product name) matches | also reported: "incl. field words" (the default rule in keyword.ts) |
| **Semantic search** | Gemini embeddings (`gemini-embedding-001`, 768 dimensions, task `SEMANTIC_SIMILARITY`) of the notice text (max 6,000 characters) and of each catalog entry (name + description + applications). Score = highest cosine similarity. Threshold = highest F1 on **DEV**, ties to the lower threshold (fewer misses). Applied unchanged to TEST. | – |
| **AI assessment** (LLM pipeline, `gemini-3.1-flash-lite`, prompt `tender-analysis-v2`) | Worth reviewing if priority HIGH or MEDIUM | also reported: INSUFFICIENT_INFO counts as worth reviewing (safer for recall) |

Embedding model check (2026-11-21, ai.google.dev/gemini-api/docs/embeddings and /pricing, both redirect to
aistudio.google.com): `gemini-embedding-001` is a current text model ("For text-only use cases, gemini-embedding-001 remains available"),
input limit 2,048 tokens, default 3,072 dimensions (768 recommended), free tier available, paid price USD 0.15 per
1M input tokens. `gemini-embedding-2` (USD 0.20) is the newer multimodal model and does not accept `taskType`.
The embedding API did not return token counts in our calls, so the paid-equivalent cost of the semantic method is an
**upper bound** (1 token per byte).

Embedding calls go through the same `AiCall` ledger and budget cap as the LLM (`analysisKey` starts with
`SEMANTIC:`, `tenderId = EVAL_SEMANTIC`). Vectors are cached in `prisma/eval-cache/embeddings.json` (not committed),
keyed by a hash of model, settings and text. Recorded mode (`APP_MODE=recorded`) never calls the network; if a
vector is missing the method is saved as **"Not run"** with the reason.

## 5. How to reproduce

```bash
npm run eval:build-dataset -- --from-archive  # restores the 48 notices from dataset-v1-records.json if missing, then applies v1
                                              # (or: npm run import:ted -- --max 250 --days 180, then npm run eval:build-dataset)
APP_MODE=live npm run eval:analyze            # LLM analysis of all 48 (free tier, idempotent, batches of AI_MAX_PER_RUN)
APP_MODE=live npm run eval:embed              # embeddings for the semantic method (cached afterwards)
npm run dev -- --port 3196                    # then label at http://localhost:3196/evaluation/labels
npm run eval:run                              # one snapshot: TEST and DEV, all methods
```

**Dataset builds.** `eval:build-dataset` refuses an incomplete build: when a notice of the definition is not in the
database (and not restored from the archive), nothing is written. `--rebuild` selects a set again from the imported
notices and always makes a **new version** (`v2`, `v3`, …, with its own definition and records file); it never reuses
or changes `v1`. It is refused once human labels exist, unless `--force`. Each version has its own `EvalLabel` rows
(`@@unique([tenderId, datasetVersion])`), so rows of other versions are ignored. The page and the runner use the
highest version in the database.

**Snapshots.** One `npm run eval:run` makes one `EvalSnapshot`:

1. It checks that the `EvalLabel` rows of the dataset version match the definition exactly (same notices, same
   split). Otherwise it refuses and saves nothing.
2. It refuses when a chosen split has fewer than 10 counted labels (Unsure and "text changed" do not count).
3. It freezes every label it uses (label, first label, `labeledContentHash`, current `contentHash`, note, labeler) in the
   snapshot, and saves one `EvalRun` row per method variant and split with the same `snapshotId`: config (model,
   prompt version, catalog version, threshold, dataset version, split), metrics, every per-notice prediction (for the
   LLM also the saved priority and explanation), tokens, cost and duration.
4. Only when all rows are saved is the snapshot marked `COMPLETE`. The page shows **only the latest COMPLETE
   snapshot**; the error table is built from that snapshot's frozen labels and predictions, never from labels changed later.

**Complete predictions or no numbers.** A method gets metrics only if it has a current prediction for **every**
counted notice of the split. For the LLM that means an analysis with status OK, the configured model and prompt
version, and `sourceHash == contentHash`. If any is missing or stale, the run is saved as **"Incomplete: N predictions
missing"** and shows no recall, precision or F1, because numbers on fewer notices would not be comparable.

`EvalRun.costEur` is 0 because the money (if any) is already counted in the `AiCall` ledger.

**Cost of setup vs scoring.** For semantic search the catalog embeddings and the DEV embeddings (used to choose the
threshold) are one-off **setup**. They are reported on their own row ("one-off setup") and are **not** part of the
cost of scoring the TEST notices. The scoring row counts only the TEST notice embeddings.

**Test data.** `npm run eval:seed-test` writes fake "E2E TEST" notices only when `EVAL_TEST_MODE=1` **and**
`DATABASE_URL` points to a file named `e2e.db`. The pages show the test dataset only when `EVAL_TEST_MODE=1`
(set by `npm run test:e2e`), and always with a "Test data" banner.

## 6. Measured facts about the pipeline runs (not accuracy)

These numbers describe cost and behaviour of the runs on 2026-11-21 (all **measured**). They say **nothing** about accuracy.

**LLM analysis** (`APP_MODE=live npm run eval:analyze`, `gemini-3.1-flash-lite`, prompt `tender-analysis-v2`, free tier):

| | Value |
|---|---|
| Notices analysed | 48 of 48 (status OK) |
| Priority | HIGH 0 · MEDIUM 19 · LOW 29 · INSUFFICIENT_INFO 0 |
| Priority by stratum | likely relevant: 11 MEDIUM / 9 LOW · ambiguous: 6 / 6 · irrelevant-looking: 2 / 14 |
| Opportunity type | INDIRECT 18 · DIRECT 1 · NONE 29 |
| Evidence quotes | 6 quotes in total, 6 verified in the notice text (100%) |
| Tokens | 164,625 input / 16,019 output (provider usage data) |
| Model time | 353 s in total, about 7.4 s per notice |
| Actual cost | EUR 0 (free tier) |
| Paid-tier equivalent | EUR 0.065 (published price × assumed USD→EUR factor 1.0) |
| Failed calls | 23 calls failed without charge (Gemini HTTP 503 "high demand" and 504 timeouts); 3 notices needed a second run of the idempotent command |

**Embeddings** (`APP_MODE=live npm run eval:embed`): 71 texts (23 catalog entries + 48 notices) in 2 requests,
2.4 s, actual cost EUR 0, paid-tier equivalent at most EUR 0.013 (upper bound, the API reported no token count).

**TED:** one search request (250 notices) for the whole dataset.

## 7. Results

**To be filled after labelling.** No metric is reported until a person has labelled the dataset and
`npm run eval:run` has been run. Copy the numbers from `/evaluation` (with their `n` and 95% ranges) only then.

## 8. Limitations

- **Small sample:** 24 TEST notices; one notice can move a percentage by 5–10 points.
- **Not random:** the stratified sample inflates the share of relevant notices (see section 2).
- **Student labels, not Wilo:** labels come from one student using a public capability list.
- **Single labeler:** no inter-rater agreement can be measured.
- **Short TED texts:** notice summaries only; tender documents (PDFs) were not read by anyone.
- **Anchoring:** suggestions use the same catalog terms as the keyword method. The first label is blind and kept,
  but a person can still change it after seeing the hint.
- **Threshold tuning on 24 DEV notices** is noisy; the semantic result can change a lot with another split.

### Reading English notices

The labels page and tender detail prefer English wording verified against the stored TED record. A TED link in English does not establish that the description is available in English. Some English-tagged notice titles still end in the original procedure title. Where a full TED field is unavailable, the pages use a cached machine translation for the same source hash, or show the original field. Use **Show original text** to check the source and its evidence.

Translation can change the meaning of technical terms. Report this limitation for labels given using machine translations. Each new first blind label keeps the available English wording, its field provenance and which view was open at save time. Previously labelled notices keep their original reading material. Snapshots carry this information alongside the original content hash. The evaluation methods continue to receive the original inputs.

For an existing local database, apply the migration with `npm run db:migrate` and regenerate the client with `npm run db:generate`. Set `DATABASE_URL` to the intended local copy. Run `npm run translate -- --limit 10` for notices with evaluation membership, or add `--all` to include other tenders. The CLI reads existing notices and skips completed source revisions. Repeat within the configured per-run limit until the pending count reaches zero. Page views never start translation.

Recorded mode uses `AI_RECORDINGS_FILE` with translation keys of the form `<contentHash>:translate-v1:<model>:1`. Missing recordings leave the original available. The browser tests exercise this command using a synthetic recording. To backfill real notices, supply matching recordings or separately authorize local Gemini use with the existing live AI configuration and budget ledger. A job interrupted by process termination can leave a row with both translation fields null. Check that no worker is active and reconcile any outstanding ledger reservation before removing that job row and retrying.
