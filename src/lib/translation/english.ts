import { createHash } from "node:crypto";
import { z } from "zod";
import { tedNoticeSchema } from "@/lib/ingestion/ted/schema";
import { normalizeNotice } from "@/lib/ingestion/ted/normalize";
import type { NoticeTranslation, Tender } from "@/generated/prisma/client";

const field = z.object({ text: z.string().trim().min(1), source: z.enum(["TED", "machine"]) });
const englishSchema = z.object({ title: field.nullable(), description: field.nullable() });
export type English = z.infer<typeof englishSchema>;
type Notice = Pick<Tender, "source" | "sourceId" | "rawJson" | "contentHash" | "title" | "language">;

function tedFields(t: Notice): English {
  const empty = { title: null, description: null };
  if (t.source !== "TED" || !t.rawJson) return empty;
  try {
    const raw = tedNoticeSchema.parse(JSON.parse(t.rawJson));
    const original = normalizeNotice(raw);
    if (raw["publication-number"] !== t.sourceId || original.contentHash !== t.contentHash) return empty;
    const first = (s?: string | string[]) => (Array.isArray(s) ? s[0] : s)?.trim();
    const procTitle = first(raw["title-proc"]?.eng);
    const noticeTitle = first(raw["notice-title"]?.eng);
    // TED often translates only the country and category prefix.
    const mixed = t.language !== "eng" && noticeTitle?.toLowerCase().includes(t.title.toLowerCase());
    const suffix = noticeTitle?.split(/\s+[–—]\s+/).at(-1);
    const sharedSuffix = !procTitle && suffix && Object.entries(raw["notice-title"] ?? {}).some(
      ([lang, value]) => lang !== "eng" && first(value)?.endsWith(suffix)
    );
    const titleText = noticeTitle && !mixed && !sharedSuffix ? noticeTitle : procTitle;
    const title = titleText ? { text: titleText, source: "TED" as const } : null;
    // TED's language arrays do not identify corresponding lots. Use a translation of the
    // hashed source text when there are lots or more than one procedure description.
    const proc = raw["description-proc"];
    const hasLots = Object.values(raw["description-lot"] ?? {}).flat().some(text => text.trim());
    const hasMultipleProcedures = Object.values(proc ?? {}).some(
      values => [values].flat().filter(text => text.trim()).length > 1,
    );
    const description = !original.descriptionTruncated && !hasLots && !hasMultipleProcedures
      ? first(proc?.eng)
      : undefined;
    return { title, description: description ? { text: description, source: "TED" } : null };
  } catch {
    return empty;
  }
}

export function englishFor(t: Notice & { translations: NoticeTranslation[] }): English | null {
  const ted = tedFields(t);
  const cached = t.translations.find(row => row.sourceHash === t.contentHash);
  const machine = (text?: string | null) => text?.trim() ? { text: text.trim(), source: "machine" as const } : null;
  const title = ted.title ?? machine(cached?.title);
  const description = ted.description ?? machine(cached?.description);
  return title || description ? { title, description } : null;
}

export function pinnedEnglish(json: string | null): English | null {
  return json ? englishSchema.parse(JSON.parse(json)) : null;
}

export function englishDigest(view: English | null) {
  return view ? createHash("sha256").update(JSON.stringify(view)).digest("hex") : null;
}
