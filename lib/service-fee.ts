/**
 * Location service fee is display-only (guests see "Service fee: X%" in menu-customer).
 * Parses a percent from a number or numeric string; returns null when invalid.
 * Valid range is 0-100, rounded to 2 decimals.
 */
export function parseServiceFeePercentInput(raw: unknown): number | null {
  let n: number;
  if (typeof raw === "number") {
    n = raw;
  } else if (typeof raw === "string" && raw.trim() !== "") {
    n = Number(raw.trim().replace(",", "."));
  } else {
    return null;
  }
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 100) / 100;
}
