import { z } from "zod";

/**
 * Shape of what TED returns. Strict on the publication number (our key), lenient everywhere else:
 * a field with an unexpected shape becomes `undefined` instead of failing the whole notice.
 */

/** TED notice numbers look like "810500-2026". */
export const PUBLICATION_NUMBER = /^\d{1,9}-\d{4}$/;

const text = z.union([z.string(), z.array(z.string())]);
/** Multilingual object keyed by 3-letter language code. Values are a string or an array of strings. */
const multilingual = z.record(z.string(), text).nullish().catch(undefined);
const stringList = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : [v]))
  .nullish()
  .catch(undefined);
const numberish = z.union([z.string(), z.number()]);

export const tedNoticeSchema = z.object({
  "publication-number": z.string().regex(PUBLICATION_NUMBER, "Not a valid TED publication number."),
  "notice-title": multilingual,
  "title-proc": multilingual,
  "description-proc": multilingual,
  "description-lot": multilingual,
  "buyer-name": multilingual,
  "buyer-country": stringList,
  "classification-cpv": stringList,
  "publication-date": z.string().nullish().catch(undefined),
  "deadline-receipt-tender-date-lot": stringList,
  "notice-type": z.string().nullish().catch(undefined),
  "estimated-value-proc": numberish.nullish().catch(undefined),
  "estimated-value-lot": z
    .union([numberish, z.array(numberish)])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .nullish()
    .catch(undefined),
  "estimated-value-cur-proc": z.string().nullish().catch(undefined),
});

export type TedNotice = z.output<typeof tedNoticeSchema>;

/** The response envelope. Notices are validated one by one later, so one bad record does not fail the page. */
export const tedEnvelopeSchema = z.object({
  notices: z.array(z.unknown()),
  totalNoticeCount: z.number().nullish().catch(undefined),
  iterationNextToken: z.string().nullish().catch(undefined),
  timedOut: z.boolean().nullish().catch(undefined),
});

export type TedEnvelope = z.output<typeof tedEnvelopeSchema>;

/** A validated notice together with the original record (kept as `rawJson`). */
export type TedRecord = { notice: TedNotice; raw: unknown };
