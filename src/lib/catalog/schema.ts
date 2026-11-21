import { z } from "zod";

/** The two Wilo brands this prototype screens tenders for. */
export const BRANDS = ["Wilo Martin", "Wilo Steinhardt"] as const;
export type Brand = (typeof BRANDS)[number];

/**
 * One public capability (product or solution) of Wilo Martin or Wilo Steinhardt.
 * Facts come from the brand websites (see sourceUrl). Synonyms are our own additions.
 */
export const CapabilitySchema = z.object({
  id: z.string().min(1),
  brand: z.enum(BRANDS),
  category: z.string().min(1),
  name: z.string().min(1),
  /** Product aliases copied from the official name in this entry. */
  productNames: z.array(z.string()).optional(),
  description: z.string().min(1),
  applications: z.array(z.string()),
  technicalConstraints: z.array(z.string()),
  sourceUrl: z.url(),
  /** ISO date (YYYY-MM-DD) when the source page was read. */
  retrievedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** e.g. "verified-official-page", "partially-verified", "placeholder-not-verified". */
  verificationStatus: z.string().min(1),
  synonyms: z.object({
    de: z.array(z.string()),
    nl: z.array(z.string()),
    en: z.array(z.string()),
  }),
  synonymsNote: z.string(),
  additionalSourceUrls: z.array(z.url()).optional(),
});

export type Capability = z.infer<typeof CapabilitySchema>;

export const CatalogSchema = z
  .array(CapabilitySchema)
  .min(1)
  .refine((items) => new Set(items.map((i) => i.id)).size === items.length, {
    message: "Capability ids must be unique",
  });
