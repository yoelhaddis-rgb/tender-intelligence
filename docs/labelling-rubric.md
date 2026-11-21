# Labelling rubric (evaluation dataset)

This rubric decides the "true" label of each notice in the evaluation dataset. The metrics on `/evaluation`
are only as good as these labels, so please follow it closely.

## The question

> Would a Wilo Martin or Wilo Steinhardt sales engineer want to **review** this notice?

You judge the **notice text only** (title, buyer, CPV codes and description as shown). You do not need to
open the tender documents. The reference is the public capability list in `src/catalog/capabilities.json`
(Martin: membrane bioreactors, MBR plants, ultrafiltration, on-board wastewater; Steinhardt: flow regulators,
throttles, weir gates, flushing systems, separators and solids removal at overflows, backwater flaps, flood
protection, level measurement).

## The three labels

| Label | When | What to write in the note |
|---|---|---|
| **Worth reviewing** | The notice **asks for**, or **clearly includes as a component**, something on the capability list. A works contract counts when the item is clearly part of the works (for example "Regenüberlaufbecken mit Drosselschacht"). | Cite the words, e.g. `"Drosselschacht" in lot 2`. |
| **Not relevant** | No item from the capability list is asked for or clearly included. Being in the right field is **not** enough (sewer cleaning, sewer inspection, pipe laying, sludge transport, building sanitary works, drinking-water pipes). | Optional: why, e.g. "only sewer cleaning service". |
| **Unsure** | You **cannot tell** from the notice (text too short, only a vague "Ausrüstung", an abbreviation that could mean something else). | What is missing. |

Unsure is fine. Unsure labels are **left out** of every metric and counted separately. Do not guess.

## Tips and traps

- **Topic ≠ fit.** "Kläranlage" or "riolering" alone is not enough. Look for the component.
- **Abbreviations.** `BMA` is a Martin product series, but in German building notices it almost always means *Brandmeldeanlage* (fire alarm). `MBR` can be a project code.
- **Generic words.** "Desinfektion" in a drinking-water pipeline, "Schütz" (contactor) in electrical work or "Messtechnik" for a tide gauge are not capability matches.
- **Works contracts.** A new stormwater tank, CSO structure or flood wall often *includes* a throttle, flap or stoplogs. Choose *Worth reviewing* only when the text names or clearly implies such a component; otherwise choose *Unsure*.
- **Language.** Notices are in German, Dutch, French or English. Use a translator if needed; do not label from the title alone.

## The assistant suggestion

Each notice shows an **assistant suggestion**. It is **not** the AI under test. It is built by a simple,
transparent procedure (`src/lib/evaluation/suggest.ts`, version `rubric-terms-v1`) from the notice text and the
capability list only:

1. Look for catalog terms (synonyms in DE/NL/EN and product names). Show each match with the text around it.
2. A specific term found → suggest **Worth reviewing**.
3. Only a short abbreviation found (2–4 capital letters, e.g. BMA) → suggest **Unsure**.
4. Only general field words (wastewater, sewer, flood protection …) → suggest **Not relevant**, or **Unsure** when the text is shorter than 400 characters.
5. Nothing found → suggest **Not relevant**.

The suggestion never reads the LLM analysis (a unit test checks this). It is preselected visually, but **nothing is
saved until you click**. Your saved label gets `reviewStatus = CONFIRMED` (same as the suggestion) or `CHANGED`.
Only CONFIRMED and CHANGED labels count in the metrics.

Because the suggestion uses the same catalog words as the keyword search, blindly agreeing would make keyword
search look better than it is. Read the notice before you click.

## How to label

1. Start the app (`npm run dev -- --port 3196`) and open `/evaluation/labels`.
2. Enter your name (saved in your browser).
3. For each notice: read the text, check the highlighted words, write a note if useful, then click
   **Worth reviewing** (key `1`), **Not relevant** (`2`) or **Unsure** (`3`). `n` / `p` move to the next / previous notice.
4. You can change a label at any time by clicking another button.
5. The AI and keyword predictions are hidden on purpose while you label, so they cannot anchor you.
