# Vision: Tender Intelligence

*Agreed with Yoel on 20–21 November 2026 (grill + align sessions). This is the shared reference for all work.*

**What it is:** a workspace that reads public tender notices (TED), puts the likely opportunities for Wilo Martin and Wilo Steinhardt at the top with checkable evidence, and always leaves the final decision to a person.

**For whom:** the sales engineer (daily work). Managers and graders look at Evaluation, Business case and Usage & costs.

**Look and feel:** Wilo's own visual language: teal `#009C82`, anthracite `#363640`, Noto Sans for the interface and Noto Serif for original tender text. Technical and calm. Sidebar navigation, funnel number cards linked by a "pipe", priority pills with a small fill-level gauge and the word always visible.

**Not:** a chatbot, a marketing page, invented numbers, automatic rejection, costs on the work screen, or an official Wilo tool. A disclaimer is always visible.

## Screens

- **Tenders:** funnel cards (Imported → Worth reviewing → Decided by you → Closing within 7 days), filters, search, work list.
- **Tender detail:** source text with numbered evidence, AI assessment beside it (mint panel), a separate "Your decision" block below.
- **Evaluation:** three methods (keyword, semantic, AI) on a fixed labelled dataset; leads with "missed opportunities".
- **Business case:** three scenarios with every value labelled (case / source / estimate) and plain-English explanations.
- **Sources, Settings, Usage & costs:** references, model settings, budget cap and measured spending.

## Key decisions

| Topic | Decision |
|---|---|
| Data | TED notices for DE, NL, AT, BE, CH, LU; last 6 months; sewer, wastewater, pumps, sewage services and flood-protection CPV families, plus decoys. Synthetic data only for tests and always labelled. |
| Labels | Based on the public Martin/Steinhardt capability list. Buttons: Worth reviewing / Not relevant / Unsure. The assistant proposes; a person confirms. |
| Priority | HIGH / MEDIUM / LOW / INSUFFICIENT_INFO, plus opportunity type: direct (buyer asks for the product) or indirect (works contract where a Wilo product is a component; approach the contractor). Deadline and value order items within a priority. |
| Model | Gemini (free tier) first, behind a provider interface. Hard budget cap EUR 10. Paid calls only for the model comparison. |
| Sharing | Private GitHub repo plus a read-only online demo link. Live AI analysis only locally. |
| Language | Everything in easy English. |
| Information categories | Verified public facts, case-provided facts, prototype assumptions, synthetic demo data, observed experimental results and proposed future measurements are always kept apart. |
