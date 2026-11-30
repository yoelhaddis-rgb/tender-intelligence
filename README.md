# Tender Intelligence

An LLM-assisted screening workspace that reads public EU tender notices, ranks the likely opportunities with checkable evidence, and leaves the decision to a person.

**VU case study (AI for Business), client: Wilo. This repo is my individual version.** A teammate did the later redesign.

**Live demo: https://tender-intelligence-iota.vercel.app** (read-only; recorded answers, no API key, nothing is saved).

![Dashboard, a MEDIUM tender, its evidence quote and the decision form](docs/img/tender.gif)

## The problem

The case brief gives about 200 European tender notices a week, of which only 3–5% are relevant for Wilo (pumps for wastewater and sewers). Searching by hand takes hours. The sales engineers of Wilo Martin (membrane technology) and Wilo Steinhardt (sewage, rainwater) need a shortlist they can trust and check.

## How it works

1. **Fetch.** Import notices from the TED API for six countries (DE, NL, AT, BE, CH, LU), filtered on CPV product codes.
2. **Catalogue.** 23 Wilo capabilities with synonyms in Dutch, German and English.
3. **LLM analysis.** Gemini rates each notice HIGH, MEDIUM or LOW. The answer is JSON, validated with zod; an invalid answer gets one retry.
4. **Evidence check.** Every quote the model gives must appear word for word in the notice text, or it is marked unverified.
5. **A human decides.** The AI suggestion and the person's decision are stored separately. Nothing is rejected or deleted automatically.

Every AI call first reserves budget in a ledger (cap EUR 10). Each analysis is stored with model, prompt version and a hash of the text, so the same analysis is never paid for twice. The online demo uses recorded answers (`APP_MODE=recorded`).

## Decisions

| Decision | Why |
|---|---|
| A human always decides | The AI proposes; a missed opportunity costs more than a false alarm. |
| Evidence quotes are mandatory | Against hallucination: each quote must occur verbatim in the source. |
| Recall over precision | Better to review ten too many than to miss one good tender. |
| No confidence percentage | The model is not calibrated, so "87% sure" would be false precision. Three categories with evidence instead. |
| Budget cap | Money is reserved before every AI call, so there are no surprises. |
| Tender text is untrusted | Against prompt injection: the text sits between markers, and instructions inside it are ignored and reported. This is not tested with an attack set. |

## Evaluation lab

The set-up is finished: 48 fixed notices split into 24 DEV and 24 TEST, three methods compared (keyword baseline, embeddings, LLM), blind first labels (the suggestion only appears after you choose) and Wilson 95% intervals. Details are in [EVALUATION.md](EVALUATION.md).

**There is no accuracy figure yet, on purpose.** Labelling needs Wilo domain knowledge: which tender is really interesting? The team did not have it, and only 3 of the 48 notices are labelled. The next step is a shadow pilot: the tool runs alongside the sales engineers, and their real choices become the labels.

What is measured is behaviour, not accuracy (run of 2026-11-21, `gemini-3.1-flash-lite`):

- all 48 notices analysed: 19 MEDIUM, 29 LOW, 0 HIGH;
- 6 of 6 evidence quotes verified in the source text;
- about 7.4 seconds per notice;
- EUR 0.065 for all 48 at paid-tier prices (EUR 0 on the free tier).

## Limitations

- No accuracy number (see above); the dataset is stratified, not random, so precision on it is better than in practice.
- Labels would come from a student with a public capability list, not from Wilo staff.
- Only the short TED notice texts are read, not the tender documents (PDFs).
- Prompt-injection defences follow the usual design but were not tested with an attack set.
- Independent student prototype, not affiliated with or endorsed by Wilo.

## Run locally

```bash
cp .env.example .env          # sets DATABASE_URL and APP_MODE=recorded; no API key needed
npm ci
cp prisma/demo/demo.sqlite prisma/dev.db   # the demo database with saved analyses
npm run dev
```

Checks: `npm run check` (lint, typecheck, 264 unit tests, build) and `npm run test:e2e` (23 browser tests).
Live AI calls need a `GEMINI_API_KEY` and `APP_MODE=live`; see [docs/ai-pipeline.md](docs/ai-pipeline.md).

Code mostly written by coding agents in a ticket, build and independent-review workflow I set up (logs in docs/internal). I chose the questions, metrics, goals and what to accept.
