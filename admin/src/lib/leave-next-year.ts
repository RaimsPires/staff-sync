/** A request dated next year is booked on next year's balance, so this year's screens add a short line for it. */

export type NextYearPart = ["pending" | "approved" | "left", number];

/** The figures of next year's line, or null when nothing is pending or approved then. */
export function nextYearParts(row: { used: number; pending: number; remaining: number } | undefined): NextYearPart[] | null {
  if (!row || (row.used <= 0 && row.pending <= 0)) return null;
  const parts: NextYearPart[] = [["pending", row.pending], ["approved", row.used]];
  return [...parts.filter(([, n]) => n > 0), ["left", row.remaining]];
}
