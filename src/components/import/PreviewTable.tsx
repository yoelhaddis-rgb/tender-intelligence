import { countryName, formatDate } from "@/lib/tenders/format";
import type { PreviewItem } from "@/lib/ingestion/ted/import";

const STATUS_TEXT: Record<PreviewItem["status"], string> = {
  new: "New",
  imported: "Already imported",
  changed: "Already imported, text changed",
};

function tedUrl(sourceId: string): string {
  return `https://ted.europa.eu/en/notice/-/detail/${encodeURIComponent(sourceId)}`;
}

export function PreviewTable({ items }: { items: PreviewItem[] }) {
  return (
    <div className="relative overflow-x-auto rounded-card border border-line bg-surface">
      <table className="w-full min-w-[900px] border-collapse text-left text-sm">
        <caption className="sr-only">Notices found on TED for these settings</caption>
        <thead className="border-b border-line bg-paper text-xs text-ink-2">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Title</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Buyer</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Country</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Published</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Deadline</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">CPV codes</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">In your list?</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.sourceId} className="border-b border-line-soft last:border-b-0">
              <td className="max-w-sm px-4 py-3 align-top">
                <span className="font-semibold">{item.title}</span>
                <a
                  href={tedUrl(item.sourceId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 block text-xs text-teal-deep underline"
                >
                  {item.sourceId} on TED<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </td>
              <td className="max-w-[14rem] px-4 py-3 align-top text-ink-2">{item.buyerName ?? "Not given"}</td>
              <td className="px-4 py-3 align-top">
                {item.buyerCountry ? (
                  <abbr title={countryName(item.buyerCountry)} className="no-underline">
                    {item.buyerCountry}
                  </abbr>
                ) : (
                  "–"
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 align-top">{formatDate(item.publicationDate ? new Date(item.publicationDate) : null)}</td>
              <td className="whitespace-nowrap px-4 py-3 align-top">{formatDate(item.deadline ? new Date(item.deadline) : null)}</td>
              <td className="px-4 py-3 align-top text-xs text-ink-2">
                {item.cpvCodes.length === 0 ? (
                  "Not given"
                ) : (
                  <>
                    {item.cpvCodes.slice(0, 3).join(", ")}
                    {item.cpvCodes.length > 3 ? ` +${item.cpvCodes.length - 3} more` : ""}
                  </>
                )}
              </td>
              <td className="px-4 py-3 align-top">
                {item.status === "new" ? (
                  <span className="font-semibold text-teal-text">{STATUS_TEXT.new}</span>
                ) : (
                  <span className="text-ink-2">{STATUS_TEXT[item.status]}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
