import { createHash } from "node:crypto";
import rawCatalog from "@/catalog/capabilities.json";
import { CatalogSchema, type Capability } from "./schema";

export { BRANDS, CapabilitySchema, CatalogSchema } from "./schema";
export type { Brand, Capability } from "./schema";

/** Parse and validate a catalog. Throws a readable error when the file is malformed. */
export function parseCatalog(data: unknown): Capability[] {
  const result = CatalogSchema.safeParse(data);
  if (!result.success) {
    throw new Error(`Capability catalog is invalid: ${result.error.message}`);
  }
  return result.data;
}

/**
 * Version of a catalog: first 12 hex characters of the SHA-256 of its JSON text
 * (re-serialised, so whitespace changes in the file do not change the version).
 */
export function catalogVersionOf(data: unknown): string {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 12);
}

/** The capability catalog from src/catalog/capabilities.json (validated at load time). */
export const CATALOG: readonly Capability[] = parseCatalog(rawCatalog);

/** Stored on every analysis, so results can be traced to the catalog they used. */
export const CATALOG_VERSION: string = catalogVersionOf(rawCatalog);

export function getCapability(id: string): Capability | undefined {
  return CATALOG.find((c) => c.id === id);
}
