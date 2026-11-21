import { COUNTRY_NAMES } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_ZONE = "Europe/Amsterdam";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

export function formatDate(date: Date | null | undefined): string {
  return date ? dateFormat.format(date) : "Not given";
}

export function formatDateTime(date: Date | null | undefined): string {
  return date ? dateTimeFormat.format(date) : "Not given";
}

/**
 * Whole days until the deadline, counted up (a deadline in 2 hours = 1 day).
 * Returns null when there is no deadline or it has already passed.
 */
export function daysUntil(deadline: Date | null | undefined, now = new Date()): number | null {
  if (!deadline) return null;
  const diff = deadline.getTime() - now.getTime();
  if (diff <= 0) return null;
  return Math.ceil(diff / DAY_MS);
}

export function isClosed(deadline: Date | null | undefined, now = new Date()): boolean {
  return !!deadline && deadline.getTime() <= now.getTime();
}

export function describeDays(days: number): string {
  return days === 1 ? "in 1 day" : `in ${days} days`;
}

export function countryName(code: string | null | undefined): string {
  if (!code) return "Unknown";
  return COUNTRY_NAMES[code.toUpperCase()] ?? code;
}

/** "Wilo Martin" -> "Martin" for compact table cells. */
export function shortBrand(brand: string | null | undefined): string | null {
  return brand ? brand.replace(/^Wilo\s+/, "") : null;
}
