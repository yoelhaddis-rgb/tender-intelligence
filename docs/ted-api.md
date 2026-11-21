# TED Search API – verified notes (accessed 2026-11-21)

All behaviour below was tested live against `POST https://api.ted.europa.eu/v3/notices/search` on 2026-11-21 (no API key, no auth). Field names and limits come from the official OpenAPI spec (`https://api.ted.europa.eu/api-v3.yaml`, linked from the Swagger UI at `https://api.ted.europa.eu/swagger-ui/index.html`) and from the docs pages listed in `SOURCES.md`. 27 search calls (≤ 0.5 s each; most with `limit` 1–3 or count-only, one with `limit` 250) plus ≈ 15 page/spec downloads – this slightly exceeds the "~15 requests" budget, mostly because of the per-country/per-CPV counts and error tests.

## 1. Request body (`PublicExpertSearchRequestV1`)

| Field | Type / default | Notes (live-verified) |
|---|---|---|
| `query` | string, **required** | Expert-search syntax (below). |
| `fields` | string[], **required**, min 1 | Which fields to return. Unknown name → 400. |
| `page` | int ≥ 1, default 1 | PAGE_NUMBER mode only. |
| `limit` | int 0–250, default 10 | `limit=300` → 400 `SEARCH_EXCEEDS_MAX_LIMIT` (max 250). |
| `scope` | `ALL` (default) / `ACTIVE` / `LATEST` | ACTIVE = only active notices; LATEST = only the current OJ S release. |
| `onlyLatestVersions` | bool, default false | Skip superseded notice versions. |
| `checkQuerySyntax` | bool, default false | `true` = validate the query without executing it. |
| `paginationMode` | `PAGE_NUMBER` (default) / `ITERATION` | |
| `iterationNextToken` | string | Opaque token from the previous response; omit on first ITERATION call. |

Response envelope: `{"notices":[{...requested fields...}], "totalNoticeCount": 3468, "iterationNextToken": null|"…", "timedOut": false}`.

### Working request (copy-paste)

```bash
curl -s -X POST https://api.ted.europa.eu/v3/notices/search \
  -H 'Content-Type: application/json' -H 'Accept: application/json' \
  -d '{
    "query": "buyer-country IN (DEU NLD AUT BEL CHE LUX) AND publication-date>=today(-180) AND notice-type IN (cn-standard cn-social cn-desg pin-cfc-standard pin-cfc-social) AND (classification-cpv=45232* OR classification-cpv=45252* OR classification-cpv=42122* OR classification-cpv=904* OR classification-cpv=4524*) SORT BY publication-date DESC",
    "fields": ["publication-number","notice-title","title-proc","description-proc","description-lot",
               "buyer-name","buyer-country","classification-cpv","publication-date",
               "deadline-receipt-tender-date-lot","notice-type","form-type",
               "estimated-value-proc","estimated-value-lot","total-value",
               "place-of-performance","contract-nature","links"],
    "limit": 50, "page": 1, "scope": "ALL", "onlyLatestVersions": true
  }'
```
(The notice-type list was count-tested: 2 001 hits; the exact request above with `fields` was tested with `notice-type=cn-standard` — see `ted-example-*.json`.)

Iteration (scroll) mode: first call with `"paginationMode":"ITERATION","limit":250` and no token; next calls repeat the identical body plus `"iterationNextToken":"<token from previous response>"`. Verified: page 2 returned the next notices and a new token; the response's `totalNoticeCount` stays constant.

## 2. Expert query syntax (verified)

- `field=value`, `field>=value`, `AND`, `OR`, `NOT`, parentheses, `IN (A B C)` (space-separated, no commas), trailing `SORT BY publication-date DESC`.
- Wildcard: `classification-cpv=45232*`.
- Dates: `YYYYMMDD` **without dashes** (`publication-date>=20260521`); relative `today(-180)` also works. `2026-05-21` → 400 `QUERY_INVALID_FIELD_FORMAT` (pattern is returned in the error).
- Country: **ISO 3166-1 alpha-3** codes (`DEU`, `NLD`, `AUT`, `BEL`, `CHE`, `LUX`). `DE` → 400 `QUERY_UNSUPPORTED_FIELD_VALUE`.
- Unknown field → 400 `QUERY_UNKNOWN_FIELD`; unbalanced query → 400 `QUERY_SYNTAX_ERROR` with line/column.
- CPV is hierarchical in TED: `classification-cpv=90400000*` and `=904*` returned the same count (511), so prefixes can be written either way. `classification-cpv` matches **any lot's** CPV code of the notice.

### Field names that work

| Purpose | Query field | Return field (shape) |
|---|---|---|
| Publication number | `publication-number` | string, e.g. `"810500-2026"` |
| Publication date | `publication-date` | `"2026-11-19+01:00"` (date with TZ offset) |
| Notice type | `notice-type` | string: `cn-standard`, `can-standard`, `can-modif`, `pin-only`, `pin-cfc-standard`, `pin-rtl`, `veat` … |
| Form type | `form-type` | `competition`, `result`, `planning`, … |
| Buyer country | `buyer-country` | array of alpha-3, e.g. `["DEU"]` |
| Place of performance | `place-of-performance` | array mixing NUTS codes and country codes (`["DEE09","DEU","DEE09"]`) – usable for filtering but noisier than `buyer-country` |
| CPV | `classification-cpv` | array of 8-digit strings, **duplicated per lot** (dedupe client-side) |
| Buyer | `buyer-name` | object keyed by language: `{"deu":["Wasser- und Abwasserverband Holtemme-Bode"]}` |
| Title | `notice-title` | object keyed by **3-letter lower-case language code**, usually all 24 EU languages, machine-assembled as "Country – CPV label – title" (e.g. `"eng":"Netherlands – Sanitary ware – CATM 4S Defensie"`) |
| Procedure title | `title-proc` | object, original language only: `{"deu":"Erweiterung der Kläranlage - Neubau mechanische Vorreinigung"}` – **best raw title** |
| Procedure description | `description-proc` | object, original language, long text |
| Lot description | `description-lot` | object `{"nld":[ "…", "…" ]}` – array, one entry per lot |
| Deadline | `deadline-receipt-tender-date-lot` | array of `"2026-12-22+01:00"` (one per lot). Missing on planning/result notices |
| Estimated value | `estimated-value-proc` (string) / `estimated-value-lot` (array) | numeric string, currency not in these fields (`estimated-value-cur-proc` exists) – **often absent** (null in all three German/Belgian samples) |
| Total value | `total-value` | number; mostly set on award notices |
| Contract nature | `contract-nature` | array: `works` / `services` / `supplies` |
| Links | `links` | see §3 |

## 3. Returned data and links

- Language codes in objects are ISO 639-3 lower-case (`deu`, `nld`, `fra`, `eng`). `links` sub-objects use upper-case (`DEU`, `ENG`, `MUL`).
- `links` = `{ "xml": {"MUL": url}, "pdf": {lang: url …}, "pdfs": {…}, "html": {lang: url}, "htmlDirect": {lang: url} }`.
  - HTML page: `https://ted.europa.eu/{lang2}/notice/-/detail/{publication-number}` (e.g. `https://ted.europa.eu/en/notice/-/detail/810500-2026`)
  - PDF: `https://ted.europa.eu/{lang2}/notice/{publication-number}/pdf`
  - XML: `https://ted.europa.eu/en/notice/{publication-number}/xml`
  - `htmlDirect`: `https://ted.europa.eu/{lang2}/notice/{publication-number}/html`
  - These patterns can be built from `publication-number` alone, so `links` need not be requested (it makes each notice ~3 KB larger).
- The notice-type distribution over the newest 250 hits of the combined scope: 136 `cn-standard`, 82 `can-standard` (award), 24 `can-modif`, 3 `pin-only`, 2 `pin-cfc-standard`, 2 `pin-rtl`, 1 `veat`. → **Filter on contract-notice types** or ~40 % of hits are already-awarded contracts.
- Pre-eForms (legacy TED-schema) notices appear with fewer fields; this was not exercised separately.

## 4. Pagination, limits, errors

- PAGE_NUMBER: max **250/page**, window `page × limit ≤ 15 000` (`page=100,limit=250` → 400 `SEARCH_WINDOW_TOO_WIDE`), max **10 000 fields per page** (= `len(fields) × limit`; 3 fields × 250 was tested OK; 18 fields × 250 = 4 500 was not tested but is below the documented cap).
- ITERATION: no cap on total, same per-page limits; the point-in-time token expires at the next OJ S release + 24 h (spec text) → `EXPIRED_ITERATION_TOKEN` / `INVALID_ITERATION_TOKEN` errors exist.
- Error body: `{"message": "...", "error": {"type": "QUERY_UNKNOWN_FIELD", "location": {...}, ...}}`, HTTP 400.
- Rate limits: **none documented**; no `X-RateLimit-*` / `Retry-After` headers were seen (CloudFront in front). No 429 was provoked. Be polite (sequential calls, cache results). Not verified: behaviour under sustained load.
- Responses took 0.2–0.5 s. New notices appear per OJ S release (working days); `publication-date` is the release day.

## 5. Counts: last 6 months, combined scope (live, 2026-11-21)

Window `publication-date>=20260521 AND <=20261121`, `scope=ALL`, all notice types, CPV = `45232*` OR `45252*` OR `42122*` OR `904*` OR `4524*`:

| Slice | Notices |
|---|---|
| **All six countries combined** | **3 468** |
| DEU / NLD / BEL / CHE / AUT / LUX | 2 255 / 523 / 329 / 173 / 139 / 49 (sum = 3 468 ✔) |
| by CPV family (6 countries) | 45232*: 1 887 · 4524*: 733 · 904*: 511 (=90400000*) · 45252*: 405 · 42122*: 152 (families overlap) |
| only competition-type notices (`cn-standard cn-social cn-desg pin-cfc-standard pin-cfc-social`) | **2 001** |
| `cn-standard`, last 180 days, `45252*` / `42122*` / (`45232*`+`4524*`+`904*`) | 197 / 68 / 1 257 |

So ≈ 2 000 candidate contract notices per 6 months ≈ 15 per publication day; the whole set fits into 14 pages of 150 or 8 pages of 250 in PAGE_NUMBER mode.

## 6. Quality caveats for the screening app (observed in samples)

- CPV filtering is **noisy**: `45232*` also matches e.g. `45232460` (sanitary works) in a Dutch defence cleaning-supplies framework (notice 374635-2026); `42122*` matched vacuum pumps for a lab (`42122450`) and lab equipment. Combine CPV with keyword/semantic screening on `title-proc`/`description-*`.
- `buyer-country=CHE` returns Swiss buyers (173) – Switzerland is not an EU member but publishes on TED (GPA); check eligibility rules per tender.
- Value and deadline are optional; do not assume present.
- Titles/descriptions are in the buyer's language; only `notice-title` is machine-translated into all languages.

## 7. Example files

- `ted-example-1-wwtp-works.json` – `cn-standard`, CPV `45252*`, 3 notices (BEL, DEU, DEU).
- `ted-example-2-pumps.json` – `cn-standard`, CPV `42122*`, 3 notices (BEL pump-station framework; two noisy lab/vacuum-pump hits).
- `ted-example-3-iteration-mode.json` – ITERATION mode with `iterationNextToken` returned, 3 notices.
Each file = `{request, response}`; `links` trimmed to ENG/DEU/NLD/MUL.

## 8. Reuse

TED legal notice (https://ted.europa.eu/en/legal-notice, accessed 2026-11-21): "Unless otherwise noted, the procurement notices published in the Supplement to the Official Journal of the European Union can be freely reused, for commercial or non-commercial purposes"; reuse policy follows Commission Decision of 12 December 2011; editorial content of the SIMAP sites is CC BY 4.0. Notices can contain personal data of contact persons – handle per GDPR (see the same legal notice, "Protection of your personal data: TED notices"); not legal advice.
