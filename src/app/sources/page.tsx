import Link from "next/link";

export const metadata = { title: "Sources & methodology · Tender Intelligence" };

export default function SourcesPage() {
  return <article className="report">
    <h1>Sources &amp; methodology</h1>
    <p>The project checked these public sources on 21 November 2026.</p>
    <section><h2>Where notices and product descriptions come from</h2>
      <p>The EU Publications Office publishes tender notices on TED. Check the original notice for the buyer’s wording and any updates. <a href="https://docs.ted.europa.eu/api/latest/search.html">TED Search API</a> · <a href="https://ted.europa.eu/en/legal-notice">TED reuse terms</a></p>
      <p>We summarise public product descriptions to check whether a notice may fit. Martin lists membrane filters for wastewater treatment. Steinhardt lists equipment for sewer and water management. The catalogue covers these two brands. <a href="https://www.martin-membrane.de/en/products/mbr-filters">Martin membrane filters</a> · <a href="https://steinhardt.de/en/products-and-services/sewer-and-water-management/">Steinhardt sewer products</a> · <a href="https://www.wilo-group.com/en/Company/International/">Wilo Group</a></p>
      <p>The assistant suggests a fit and shows supporting text. Check the wording and record your own decision. Synthetic notices are examples created for testing.</p>
    </section>
    <section><h2>What the business case numbers mean</h2>
      <p><strong>Case.</strong> The brief gives about 200 notices a week and a relevant share of 3–5%. Wilo’s actual workload still needs to be measured.</p>
      <p><strong>Source.</strong> A study at a construction firm supports about one minute for a quick scan. A deeper review can take longer. <a href="https://kth.diva-portal.org/smash/get/diva2:2101569/FULLTEXT01.pdf">KTH tender screening study</a></p>
      <p><strong>Estimate.</strong> Scenario review times, quick-glance times, flagged shares and hourly costs are assumptions. The research brief checks its hourly estimates against the 2025 German manufacturing average of €49.50 per hour. <a href="https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/04/PD26_148_624.html">Destatis labour costs</a></p>
      <p><strong>Measured usage.</strong> Live calls record provider token counts. The server calculates cost using the configured billing tier, published rates and an assumed euro conversion. Replays make no new calls. <a href="https://ai.google.dev/gemini-api/docs/pricing">Gemini rates</a> · <a href="https://developers.openai.com/api/docs/pricing">OpenAI rates</a></p>
    </section>
    <section><h2>What to measure in a pilot</h2>
      <p>Time the manual scan and the review of flagged notices. Ask a person to check unflagged notices too, so missed opportunities are counted. Use these observations to replace assumptions in the <Link href="/business-case">business case</Link>.</p>
    </section>
  </article>;
}
