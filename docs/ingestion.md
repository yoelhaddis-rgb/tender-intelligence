# TED ingestion (FBB-98)

This page explains how the app gets public tender notices from TED, what is saved, and what is not done.
API details (verified live) are in [ted-api.md](ted-api.md).

## What is fetched

- Source: the public TED Search API (`https://api.ted.europa.eu/v3/notices/search`). No key, no login.
- The URL is fixed in the code. Nobody can point the importer at another address.
- Only **contract notices** are fetched (`cn-standard`, `cn-social`, `cn-desg`, `pin-cfc-standard`, `pin-cfc-social`). Award notices are left out, because those tenders are already won.
- Only the newest version of each notice (`onlyLatestVersions`).
- Fields per notice: publication number, title (original language and machine-translated), description, lot descriptions, buyer name and country, CPV codes, publication date, lot deadlines, notice type and the estimated value if given.

## Default scope

| Setting | Default | Choices in the form |
|---|---|---|
| Countries of the buyer | DEU, NLD, AUT, BEL, CHE, LUX | any of the six |
| CPV families | 45232 (sewer works), 45252 (wastewater plant works), 42122 (pumps), 904 (sewage & refuse services), 4524 (hydraulic / flood protection works) | any of the five |
| Period | last 180 days | 30, 90 or 180 days |
| Maximum notices | 60 | 10 to 250 (the command line accepts up to 500) |

The query text is built from these values in `src/lib/ingestion/ted/query.ts`. Country codes and notice types are checked against a whitelist, CPV prefixes must be 2 to 8 digits, dates must be real `YYYYMMDD` dates. Anything else is refused before a request is made.

CPV filtering at TED is noisy (for example a lab vacuum pump matches "pumps"). The import brings in everything in scope; the screening step later decides what is relevant.

## How to run it

- In the app: **Import public tenders** (button on the Tenders page, or `/import`). Choose the settings, click **Preview**, check the table, click **Import these notices**.
- Command line: `npm run import:ted -- --max 60 --days 180` (optional: `--countries DEU,NLD`, `--cpv 45232,904`). It prints a summary.
- Preview fetches and reads the notices but saves nothing. "Import these notices" saves exactly the notices that were in the preview.

## What is saved

One `Tender` row per notice, with `source = TED`, `sourceId = publication number` and `dataCategory = REAL_PUBLIC`.

- **Title**: the original-language procedure title. If missing, the machine-translated notice title (English, then German, then Dutch).
- **Description**: procedure description plus the different lot descriptions, joined. Cut at 20 000 characters with a `[truncated]` marker.
- **Country**: TED sends 3-letter codes (DEU). The app stores 2-letter codes (DE) like the rest of the app. The original record keeps the 3-letter code.
- **CPV codes**: each code once (TED repeats them per lot).
- **Deadline**: the earliest lot deadline. TED gives a date, not a time, so the deadline is the start of that day.
- **Value and currency**: only when TED gives them. We never add up several lot values.
- **Link**: `https://ted.europa.eu/en/notice/-/detail/{publication number}`.
- **Analysis text**: title, buyer, CPV codes and description in plain text. Its SHA-256 is the `contentHash`.
- **Raw record**: the original TED record is kept in `rawJson`.
- Missing values stay empty (`null`). Nothing is guessed.

Every import also writes an `ImportBatch` row: the settings, how many were fetched, created, already known, the errors, and status `DONE`, `PARTIAL` or `FAILED`.

## Duplicates

A notice is the same notice when `source` and publication number match.

- Not in the database yet: **created**.
- In the database with the same `contentHash`: **duplicate**, nothing changes.
- In the database with a different `contentHash` (TED changed the text): the text is **updated** (and counted as a duplicate that was updated). The tender keeps its id, so earlier analyses and your review decisions stay attached. The analysis is then marked as old, because its `contentHash` no longer matches.
- Synthetic examples and other sources are never touched.

## Limits and politeness

- Up to 250 notices per request (TED's maximum), at most 500 notices per import.
- Pages are fetched one after the other with a 1 second pause. Paging uses TED's iteration token.
- 20 second timeout per request. On 429 or a 5xx error or a network error: up to 2 retries with a growing pause.
- The answer from TED is checked with a schema. A notice with a bad publication number is skipped and reported. Other fields are read leniently.

## Errors

- **TED down or too slow**: the batch is saved as `FAILED`, the page shows "TED did not respond. Your existing tenders are safe. Try again later." Nothing in the database is changed.
- **One notice cannot be read or saved** (for example no title): that notice is skipped and written in the error list. The other notices are still imported and the batch is `PARTIAL`.
- **A later page fails**: the notices already fetched are saved and the batch is `PARTIAL`.
- **TED refuses the query** (status 400): the message from TED is shown.

## Tests without the live API

Unit tests use saved real responses (`tests/fixtures/ted/`) and a fake `fetch`. The Playwright tests start the app with `TED_FIXTURE_MODE=1`, which serves the same saved files instead of calling TED. `npm run test:e2e` also uses its own database (`prisma/e2e.db`), so your real imports are not touched.

## What is NOT done

- No download of tender documents (PDF, XML, attachments). Only the notice data from the search API.
- No OCR and no reading of attachments.
- No automatic or scheduled imports. An import runs when someone starts it.
- No check of eligibility rules (for example Swiss tenders under GPA).
- No import of award notices or planning-only notices.
- Estimated values are often missing at TED; we show them only when given. A currency is only known for the procedure value.

## Reuse of TED data

TED legal notice (accessed 2026-11-21): unless otherwise noted, notices published in the Supplement to the Official Journal of the EU can be freely reused for commercial and non-commercial purposes (Commission Decision of 12 December 2011). Notices can contain personal data of contact persons. This app does not request contact fields, but the original record in `rawJson` is stored as TED sent it. Handle it according to GDPR. This is not legal advice.
