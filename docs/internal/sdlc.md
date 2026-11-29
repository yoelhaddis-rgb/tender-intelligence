# How we work (agentic SDLC)

1. **Ticket first.** Every change is an Orbit issue in project *Wilo Tender Intelligence* (team FBB) with a goal, acceptance criteria, a "done when", one `model:*` label and a type label. New ideas become new tickets.
2. **Branch per ticket.** Branch name comes from Orbit (`yoel-haddis/fbb-NN-...`), so the PR links to the ticket.
3. **Build.** The builder model follows the ticket label. Builders never commit; the orchestrator does.
4. **Verify locally.** `npm run check` (lint, typecheck, unit tests, build) plus `npm run test:e2e` for UI changes. Look at a screenshot for anything visual.
5. **PR** with the template. Ticket moves to *In Review*.
6. **Review** by a different model than the builder. Blocking findings are fixed; larger nits become follow-up tickets.
7. **CI green** on the latest commit, then merge to `main`. Ticket to *Done* with a comment (PR link, outcome, model).
8. **Model log.** One row per finished ticket in `docs/internal/model-log.md`.

## Definition of done

- Lint, typecheck, unit tests, build and smoke tests pass, or failures are written down honestly.
- Every visible number is real data or labelled as example / assumption / synthetic.
- No secrets in git. API keys are server-side only.
- AI output and human decisions are stored and shown separately. Nothing is auto-rejected or deleted.
- Documentation updated where behaviour changed.
