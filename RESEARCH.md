# Tender Intelligence for Wilo – Research Brief

Prepared for: VU Amsterdam, AI for Business (Dragon's Den pitch on 4 Dec 2026)
All sources accessed on **2026-11-21**.

**Labels:** **VF** = VERIFIED FACT (an independent or official source). **VC** = VENDOR CLAIM (the seller's own marketing). **OE** = OUR ESTIMATE (our own reasoning, with the calculation shown).

**How the sources were read:** ✔ means we opened and read the page or PDF ourselves. Sources without ✔ were found through a web search tool that summarises pages; we did not read the original page. Check any number without ✔ before it goes on a slide.

---

## 1. Market: AI tender discovery and screening tools

| Vendor (HQ) | What it does / AI features | Public price | Claimed effect | Label |
|---|---|---|---|---|
| **Tendium** (SE, Nordics + EU) | Tender filters, "intelligent search", AI tender summaries, Louie AI assistant, bid studio. Unlimited users. ✔ [tendium.com/pricing](https://tendium.com/pricing) | Light: **from €125/month**. Core and Scale: "scales with bids/year" (price on request). ✔ | Innofactor case: triage time per tender cut from **10 min to 25 s**; at least 25% saved on monitoring ([stargazy.io](https://stargazy.io/proposal-software/tendium), a third-party summary of the case) | VC |
| **Stotles** (UK/IE) | Tender feed with "tender fit scoring", AI bid/no-bid reports, MCP access ✔ [stotles.com/pricing](https://www.stotles.com/pricing) | Free £0. Basic **£99/month** (billed yearly, £1,188 + VAT). Growth from £475/month. Bid Studio Growth from £495/month (15 AI bid/no-bid reports a month). Combined plan from £873/month. ✔ | – | VC |
| **Mercell** (NO, pan-EU) | AI profile builder, NLP semantic matching, 1-page AI summaries, early signals from council minutes, plus daily human checking by local data specialists ([info.mercell.com](https://info.mercell.com/en/for-suppliers/tender-discovery)) | Not public | – | VC |
| **DTAD** (DE) | More than 12,000 sources, semantic search, KI assistant "Frank" that extracts suitability and award criteria for go/no-go ([dtad.com](https://www.dtad.com/de/), [ki-syndikat.de](https://www.ki-syndikat.de/tools/dtad/)) | Not public. One comparison site quotes €639/month ([procuris.eu](https://www.procuris.eu/blog/ausschreibungen-ki-tool-vergleich), not independent: it is a competitor) | – | VC |
| **Brainial** (NL) | AI tender analysis, risk spotting, Q&A over tender documents ([brainial.com/clients](https://brainial.com/clients)) | Not public | Croonwolter & Dros: 50%+ less time on qualifying. Salverda: 4 h → 1 h. CSU: bid/no-bid 50% faster | VC |
| **Altura** (NL) | Bid management: reads tender packs, extracts requirements, supports go/no-go, signals tenders via TenderNed. Clients include BAM NL and EY ([altura.io](https://altura.io/en)). Raised €8M ([siliconcanals.com](https://siliconcanals.com/amsterdams-altura-bags-e8m/)) | Not public | – | VC |
| **Tenderbase** (UK) | Plain-English AI search, Excellent/Good/Potential match ratings with reasons ([tenderbase.co.uk](https://tenderbase.co.uk/services/tender-management/tender-scoring-system)) | Not found | "Up to 75%" less search time | VC |
| **Deltek GovWin IQ** (US/CA) | "Smart Search" in natural language plus Smart Tags ([deltek.com](https://www.deltek.com/resources/articles/deltek-business-development-growth-ai/)) | Not public | – | VC |
| **Vergabe24** (DE) | Keyword and filter search only; no AI ranking for bidders ([procuris.eu](https://www.procuris.eu/blog/ausschreibungsportal-vergleich-2026), a competitor's comparison) | – | – | VC |
| **TenderNed** (NL, government) | Free interest profile (filters by CPV code, region and keyword). TenderTrends AI dashboard for market analysis ([tenderned.nl/tools](https://www.tenderned.nl/cms/nl/tools)) | Free | – | VF |
| Newer DACH/NL tools | Patterno, BidFix, procuris, Vergabepilot, Tendit (DE); Tender-AI.nl (score 0–100 → YES/REVIEW/NO), TenderRender (NL) ([tender-ai.nl](https://tender-ai.nl/tender-monitoring), [patterno.de](https://www.patterno.de/de/vergabe-portale/vergabe24)) | Varies | – | VC |

**Do any of them target water or engineering suppliers?** We found **no vendor focused on water or pump OEMs**. DTAD has a "Wasserbau" (hydraulic engineering) category ([dtad.com](https://www.dtad.com/de/ausschreibungen/branchen/wasserbau)). Brainial and Altura have construction and installation clients (Croonwolter & Dros, BAM). All the tools are horizontal: they work across industries. **This is the gap for us:** a screener that knows the Martin and Steinhardt product scope (MBR, flow throttles, flood gates and similar) and quotes the evidence it relies on. (OE)

**Volume context:** around **871,000 notices were published on TED in 2025**, roughly 3,000–4,000 a day ([publicbi.com](https://www.publicbi.com/post/data-story-notices-published-in-ted) ✔; independent analysis, not the EU itself). The case's figure of about 200 a week is therefore already a narrow pre-filter. (VF, with the caveat that this is not an official EU number)

## 2. Competitors and Wilo itself

| Company | Provable AI in sales, CRM or tendering | Source | Label |
|---|---|---|---|
| **Veolia** (Eau France) | **VivaOGPT** runs on Gemini inside Veolia Secure GPT and analyses tender files from local authorities (DCE). About 150 files since its launch in Nov 2024, with a gain of **one working day per file per business developer**. Veolia expects 300+ files a year, which is about 300 person-days. | ✔ [journaldunet.com](https://www.journaldunet.com/intelligence-artificielle/1542221-veolia-deploie-un-chatgpt-interne-adosse-a-280-bases-de-donnees). Also the Veolia 2024 URD ([veolia.com PDF](https://www.veolia.com/sites/g/files/dvc4206/files/document/2025/03/Veolia_2024_URD.pdf)) | VF (press interview with Veolia staff) |
| **KSB** | The Business Innovation Lab tested **VoiceLine**, an AI tool that writes CRM visit reports for field sales from voice input. The 2024 group report mentions GenAI for process efficiency. | [ksb.com](https://www.ksb.com/de-global/stream-of-stories/technologie/business-innovation-lab), [KSB 2024 report](https://online-report.ksb.com/online-report/2024/assets/downloads/en/ksb_konzernlagebericht_2024_en.pdf) | VF (company source) |
| **Xylem** | A job posting for a Commercial Excellence role in Treatment asks the person to "use and develop AI tools" to improve **bid governance** and opportunity management. The 10-K names AI as an area of investment. No sales-AI case study found. | [builtin.com job](https://builtin.com/job/project-manager-commercial-excellence-performance-management/8412228), [SEC 10-K](https://www.sec.gov/Archives/edgar/data/1524472/000152447226000012/xyl-20251231.htm) | VF (job ad and filing) |
| **SUEZ** | Uses XaitProposal (proposal software, not AI-specific) for tender responses. The AIforSUEZ programme covers GenAI for customer support. | [xait.com](https://www.xait.com/customer-stories/tp/suez), [suez.com](https://www.suez.com/en/group/innovation/artificial-intelligence) | VC / VF |
| **Grundfos** | The 2025 annual report states "Differentiate through software, digital and AI", aimed at products. **We found no AI use in sales or tendering.** | [Grundfos AR 2025](https://www.grundfos.com/media/reports/grundfos-annual-report-2025) | VF |
| **Sulzer** | Uses a CPQ configurator at Nordic Water, a Sulzer group company (rule-based, not AI). Caution: "Sulzer GmbH", which offers AI services, is a **different company** (a German IT firm). | [combinum.com](https://combinum.com/customers/nordic-water/) | VC |
| **Huber SE, Evoqua, Kubota** | **No public evidence found** of AI use in sales or tendering. A "HUBER Business AI Podcast" exists but does not appear to be from Huber SE. | – | – |

**What Wilo says publicly**
- **WiloGPT** launched on 10 Oct 2023 as an internal chatbot inside Wilo's IT infrastructure. About 200 pilot users made up to 600 queries a day. The plan is to train it further on Wilo product data ([wilo.com press release](https://wilo.com/de/Medien/Corporate-News/KI-Chatbot-WiloGPT-Digitaler-Pioniergeist-trifft-k%C3%BCnstliche-Intelligenz_38720.html), [worldpumps.com](https://www.worldpumps.com/content/news/wilo-launches-ai-chatbot-for-employees/)). (VF, company source)
- Under the strategy "Ambition 2025", Wilo aims to be the "digital pioneer" of the pump industry. The 2025 annual report introduces a **"WATER AI"** strategy ("embed, enable, embrace") that expands "the targeted use of AI across all business areas" ([wilo.com strategy](https://wilo.com/oem/en/Who-we-are/Group-Strategy/Global-challenge-and-strategy/), [Wilo AR 2025](https://www.lobbyregister.bundestag.de/media/6b/f6/823014/Geschaefts-und-Nachhaltigkeitsbericht-2025.pdf)). (VF, company source)
- **Pitch hook:** Tender Intelligence is a concrete "enable" use case for WATER AI. It could also run on WiloGPT-style internal infrastructure. (OE)

## 3. Benchmarks for the business case

### a. Time to screen one notice
| Value | Evidence | Label |
|---|---|---|
| **~0.5–1 min** (quick scan of a title list) | KTH thesis, construction firm: a human screened **125–175 tenders a day in 1.0–2.0 h** ✔ [KTH DiVA](https://kth.diva-portal.org/smash/get/diva2:2101569/FULLTEXT01.pdf) | VF (academic) |
| **5–10 min** (rapid first gate) | Two-gate process: a 5–10 min screen, then 1–2 h deep evaluation for notices that pass ([intellectible.com](https://intellectible.com/feeds/blog/government-contract-pipeline)). Innofactor took 10 min per tender before Tendium (VC) | VC |
| **15–30 min** (first qualification) | 15-min method guides ([bidscript.co.uk](https://www.bidscript.co.uk/blog/bid-no-bid-decision-framework)); a preliminary bid/no-bid in ≤30 min ([bidwell.app](https://bidwell.app/guides/bid-no-bid-decision-tree-smb)) | VC |
| Full go/no-go: 8–15 h; full bid: 40–120 h | [cobl.ai](https://www.cobl.ai/blog/go-no-go-decision-bid-qualification); "APMP benchmarks" as cited by [forgent.ai](https://www.forgent.ai/blog/bid-no-bid-entscheidung-framework). We did not find the APMP original. | VC |

### b. Hourly cost of a sales engineer in Germany
- Destatis: labour cost **€45.00 per hour worked** (2025, whole economy). **Manufacturing: €49.50 per hour.** ✔ [destatis.de PM 26/148](https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/04/PD26_148_624.html) (VF)
- Non-wage costs: **€29 per €100 of gross pay** in 2025 ([destatis.de table](https://www.destatis.de/DE/Themen/Arbeit/Arbeitskosten-Lohnnebenkosten/Tabellen/lohnkosten-deutschland.html)). We used a loading factor of 1.29. (VF)
- StepStone median gross salary: **Sales Engineer €58,200** (range €50,500–69,600). **Vertriebsingenieur/in Maschinenbau €65,600** (range €57,200–77,400). ✔ [stepstone.de](https://www.stepstone.de/gehalt/Sales-Engineer.html), [stepstone.de](https://www.stepstone.de/gehalt/Vertriebsingenieur-in-Maschinenbau.html) (VF, job-portal data)
- kununu: Vertriebsinnendienst (inside sales) in industry averages **€46,300** ([kununu.com](https://www.kununu.com/de/gehalt/sachbearbeiter-in-vertriebsinnendienst-16673)) (VF, crowd-sourced)
- **OE:** hourly cost = gross salary × 1.29 ÷ productive hours.
  - Low: €46,300 × 1.29 ÷ 1,700 h = **€35**
  - Base: €65,600 × 1.29 ÷ 1,600 h = **€53**
  - High: €77,400 × 1.29 ÷ 1,500 h = **€67**
  - The base value fits Destatis' manufacturing average of €49.50 per hour.

### c. How accurate are LLMs at relevance screening?
| Study | Result | Label |
|---|---|---|
| KTH thesis (2026), LLM tender screener at a construction firm, 13-day live run in parallel with the human | **Recall 97.4%** (147 of 151 human picks; 4 missed, about 1 every 3 working days). **Precision 23.9%** (3 of 4 flags were not picked by the human). The design deliberately casts a wide net because missing a tender costs more than a false alarm. ✔ | VF |
| Same thesis, historical check on 9,650 tenders | 88.3% exact match ✔ | VF |
| GPT-4, systematic-review screening (*Environmental Evidence*, 2025) | Recall 0.96 at a 0.8 cutoff with **75% of screening work saved**, but precision only 0.05 ([PMC12016299](https://pmc.ncbi.nlm.nih.gov/articles/PMC12016299/)) | VF |
| SESR-Eval benchmark (2025) | GPT-4o: precision 0.40, recall 0.66. The authors advise **not** to fully automate ([arXiv 2507.19027](https://arxiv.org/html/2507.19027v1)) | VF |

**Takeaway (OE):** with tuning for high recall, expect **about 95–97% recall and 20–40% precision**. The tool narrows the list; a human still decides. Plan for roughly 1 miss in 30–50 relevant tenders, and measure that rate in the pilot.

### d. Running costs
**LLM API prices** (USD per 1M tokens, standard tier) ✔ [ai.google.dev pricing](https://ai.google.dev/gemini-api/docs/pricing) and ✔ [developers.openai.com pricing](https://developers.openai.com/api/docs/pricing):

| Model id | Input | Output | Notes |
|---|---|---|---|
| `gemini-2.5-flash-lite` | $0.10 | $0.40 | Free tier exists |
| `gemini-3.1-flash-lite` | $0.25 | $1.50 | Free tier exists; Batch API costs 50% less |
| `gemini-3.5-flash-lite` | $0.30 | $2.50 | Free tier exists |
| `gemini-3.8-flash` | $0.75 | $3.75 | Rises to $1.50 / $7.50 from 1 Jan 2027 |
| `gpt-6-luna` | $0.10 | $0.50 | Batch: $0.05 / $0.25 |
| `gpt-5-nano` / `gpt-5-mini` | $0.05 / $0.25 | $0.40 / $2.00 | Older models, still listed |
| `gpt-6.1-terra` | $1.00 | $5.00 | |

**Data-use terms**
- **Gemini free tier:** content is "used to improve our products", and "human reviewers may read" inputs and outputs. However, for users in the EEA, Switzerland and the UK, the **paid-tier data terms apply even to free quota**. Also: "**You may use only Paid Services when making API Clients available to users in the EEA**". This means a Wilo tool used by EU staff must run on the paid tier. ✔ [ai.google.dev/gemini-api/terms](https://ai.google.dev/gemini-api/terms) (VF)
- **OpenAI:** API data is not used for training unless the customer opts in. Abuse-monitoring logs are kept for up to 30 days, and Zero Data Retention is available on approval. The pricing page shows **no free token tier**. ✔ [OpenAI "your data"](https://developers.openai.com/api/docs/guides/your-data) (VF)

**OE cost per tender:** assume about 4,000 input and 400 output tokens per notice.
- With `gemini-3.1-flash-lite`: about **$0.0016 per notice**. 200 notices a week → about $0.32 a week, or **$15–20 a year**.
- If the tool also reads full tender packs (about 50,000 tokens) with `gemini-3.8-flash`: about $0.04 per notice, or **$400–1,000 a year**.

**Maintenance:** an industry rule of thumb is **15–20% of build cost per year**. This is a convention, not a single study ([ftech.ltd](https://ftech.ltd/blog/annual-software-maintenance-cost), [eltexsoft.com](https://eltexsoft.com/blog/software-maintenance-cost/)). (VC)

**Hosting:** we did not verify hosting prices.

### e. Size of the water and wastewater opportunity
- **NL:** the water boards (waterschappen) plan to invest **€3.1bn a year in 2025–2029**, of which **€1.085bn a year goes to wastewater treatment**. For 2026–2030 the figures are €3.3bn and €1.29bn a year ([Unie van Waterschappen doc via eerstekamer.nl](https://www.eerstekamer.nl/overig/20260526/waterschapsbelasting_2026_het_hoe/document3/f=/vmxwjq9jd2v3.pdf)). Municipal sewers add about €1bn a year ([officielebekendmakingen.nl](https://zoek.officielebekendmakingen.nl/kst-28966-22.odt)). (VF)
- **DE:** about **€10bn a year** is invested in water and wastewater. The need is estimated at about €40bn a year for 2025–2044, about €26bn of it for wastewater (VKU study, [kommunal.de PDF](https://kommunal.de/sites/default/files/2025-04/VKU-Studie_Investitionen__Ab-_Wasserwirtschaft-1.pdf)). These contracts must be put out to public tender ([UBA](https://www.umweltbundesamt.de/system/files/medien/publikation/long/2752.pdf)). (VF; the VKU is an industry association)

## 4. Lessons: what to copy and what to avoid

1. **Optimise for recall, not accuracy.** A missed tender can cost a whole contract; a false alarm costs seconds (KTH ✔). Show a "review" band rather than a single yes/no, as Tender-AI.nl does with YES/REVIEW/NO.
2. **Avoid over-alerting.** Broad CPV and keyword alerts lead to alert fatigue: reps mute the feed and good tenders slip through ([commercial-consulting.co.uk](https://www.commercial-consulting.co.uk/post/over-reliance-on-manual-searches-and-email-notifications)). Rank the notices, cap the daily list and send one digest.
3. **Quote the evidence.** Tenderbase shows the reason behind each match, and Mercell adds human checking. Quoted text builds trust and makes errors easy to spot.
4. **CPV codes are unreliable.** In the KTH study, misses came from "misleading" CPV codes and generic titles ✔. Read the description text, not only the codes.
5. **Data protection.** Never use free tiers for a production tool in the EU (Gemini terms ✔). Prefer a paid tier or Wilo's internal WiloGPT environment, as Veolia does with Secure GPT.
6. **Adoption.** Run it in parallel with the current process first. In the KTH study, time savings stayed "potential rather than realised" because the screener kept her manual routine ✔. Set a pilot goal: "screener stops the manual scan in week 3". Start with one narrow job ([bidwell.app](https://bidwell.app/blog/ai-and-automation)).
7. **Do not let it decide automatically.** Even the best screening models are not recommended for full automation (SESR-Eval).

## 5. Pitch angle: five talking points

1. **"Veolia already saves one working day per tender file with GenAI."** Wilo's water-market peer is using it today. ✔ [JDN](https://www.journaldunet.com/intelligence-artificielle/1542221-veolia-deploie-un-chatgpt-interne-adosse-a-280-bases-de-donnees)
2. **"It catches 97 of every 100 relevant tenders."** A comparable LLM screener caught 97.4% of the tenders a human picked ✔ KTH. At Wilo's volume (about 8 relevant notices a week), that means roughly 1 miss every 5 weeks (OE), and the miss rate is measured in the pilot.
3. **"Screening costs less than €0.01 per tender."** About $0.0016 per notice on `gemini-3.1-flash-lite`, compared with about €4.40 for 5 minutes of a €53/h engineer. ✔ Gemini pricing + Destatis/StepStone (OE)
4. **"Give engineers about 15 hours a week back."** 200 notices × 5 min ≈ 17 h a week today. Reviewing about 40 flagged notices at 3 min each is about 2 h a week. That saves about 14.7 h a week, or ~€36k a year at €53/h over 46 weeks (OE; the inputs are in the table below).
5. **"Delivers WATER AI in sales."** Wilo's own strategy promises AI "across all business areas", and this is a small, safe, human-in-the-loop first step. [Wilo AR 2025](https://www.lobbyregister.bundestag.de/media/6b/f6/823014/Geschaefts-und-Nachhaltigkeitsbericht-2025.pdf)

## Business case inputs

| Variable | Low | Base | High | Source | Label |
|---|---|---|---|---|---|
| Notices per week | 150 | 200 | 250 | Case brief (±25% is our range) | Case / OE |
| Share relevant | 3% | 4% | 5% | Case brief | Case |
| Manual screening time per notice (min) | 1 | 5 | 15 | KTH ✔; intellectible; bidscript | VF / VC |
| Gross salary (€/yr) | 46,300 | 65,600 | 77,400 | kununu; StepStone ✔ | VF |
| Employer loading factor | 1.25 | 1.29 | 1.35 | Destatis (€29 per €100) | VF (low/high are OE) |
| Productive hours per year | 1,700 | 1,600 | 1,500 | Assumption | OE |
| Fully loaded hourly cost (€) | 35 | 53 | 67 | Calculated; Destatis manufacturing €49.50 ✔ as a check | OE |
| Manual screening hours per week | 2.5 | 16.7 | 62.5 | notices × min | OE |
| Recall of the AI screener | 90% | 96% | 98% | KTH ✔ 97.4%; PMC 0.96 | VF |
| Share of notices flagged for review | 40% | 20% | 12% | relevant ÷ precision (precision 10–40%) | OE |
| Review time per flagged notice with evidence (min) | 5 | 3 | 1.5 | Innofactor 25 s (VC); our assumption | OE |
| LLM cost per notice ($) | 0.0005 | 0.0016 | 0.04 | Gemini/OpenAI pricing ✔ × token estimate | VF + OE |
| LLM cost per year ($) | ~5 | ~20 | ~1,000 | Calculated | OE |
| Maintenance (% of build cost per year) | 15% | 20% | 25% | Industry rule of thumb | VC |
| Commercial tool, alternative (€/month) | 0 (Stotles Free) | 125 (Tendium Light) | 639 (DTAD, reported) | Vendor pages ✔ | VC |
| Water-board wastewater investment, NL (€bn/yr) | – | 1.09–1.29 | – | Unie van Waterschappen | VF |
| Water + wastewater investment, DE (€bn/yr) | – | ~10 | 40 (need) | VKU | VF (industry association) |
| Veolia saving per tender file | – | 1 day | – | JDN ✔ | VF |

## What we could not verify
- The case figures (200 notices a week, 3–5% relevant). We found no Wilo data.
- The original APMP studies behind the "40–120 h per bid" and win-rate figures; we only found them as secondary citations.
- Any Wilo-specific value per won tender or win rate, so we cannot put a number on a missed opportunity.
- AI use in sales or tendering at Grundfos, Huber SE, Evoqua or Kubota (none found). For Xylem we have only a job posting.
- DTAD's price (one competitor blog only). Prices for Mercell, Brainial and Altura are not public.
- The Tendium Innofactor case (10 min → 25 s) on Tendium's own site; we saw only a third-party summary.
- Hosting costs for the prototype.
- The PwC/London Economics/Ecorys EU study on firms' bidding costs (14–29 person-days per contract appeared in a search summary; we did not check the original).
- Sources without ✔ were read through search summaries only and should be checked before they go on a slide.
