const UNITS = ["", "K", "M", "B", "T"] as const;

/**
 * Compact display for endless-mode numbers: 999, 1K, 12.3K, 1.2M, 3B, 1.4T.
 * Invalid/non-finite values render as an em dash.
 */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";

  let scaled = value;
  let unit = 0;
  while (Math.abs(scaled) >= 999.5 && unit < UNITS.length - 1) {
    scaled /= 1000;
    unit++;
  }

  if (unit === 0) return String(Math.round(scaled));

  const decimals = Math.abs(scaled) < 100 ? 1 : 0;
  return `${scaled.toFixed(decimals).replace(/\.0$/, "")}${UNITS[unit]}`;
}
