import { CATALOG } from "@/lib/catalog";

/** Collapsible list of the public Martin / Steinhardt capabilities, so a labeller without domain knowledge can compare. */
export function CapabilityCheatSheet() {
  const brands = ["Wilo Martin", "Wilo Steinhardt"] as const;
  return (
    <details className="rounded-[6px] border border-line bg-surface px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">
        Show the capability list ({CATALOG.length} public products and solutions)
      </summary>
      <p className="mt-2 text-ink-2">
        From the official Wilo Martin and Steinhardt websites (see Sources). Typical tender words are our own additions.
      </p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {brands.map((brand) => (
          <section key={brand}>
            <h2 className="mb-2 font-semibold">{brand}</h2>
            <ul className="grid gap-2">
              {CATALOG.filter((c) => c.brand === brand).map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{c.name}</span>
                  <span className="block text-xs text-ink-2">
                    Typical tender words: {[...c.synonyms.de.slice(0, 3), ...c.synonyms.nl.slice(0, 2), ...c.synonyms.en.slice(0, 2)].join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
