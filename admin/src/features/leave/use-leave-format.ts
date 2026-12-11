import { useFormatter } from "next-intl";
import { useMemo } from "react";
import { daysBetween, isoOfInstant, todayIso } from "@/lib/dates";
import { useSettings } from "@/store/settings";

const DAY_MS = 86_400_000;

/** Locale-aware formatting of leave dates and submission times; submission days are counted in the company's time zone. */
export function useLeaveFormat() {
  const format = useFormatter();
  const zone = useSettings((s) => s.values.tz) || "UTC";
  return useMemo(() => ({
    /** "Fri 23 Oct" for one day, "26–30 Oct" for a range. */
    range(from: string, to: string): string {
      const a = new Date(`${from}T00:00`);
      const b = new Date(`${to}T00:00`);
      return from === to
        ? format.dateTime(a, { weekday: "short", day: "numeric", month: "short" })
        : `${format.dateTime(a, { day: "numeric", month: "short" })} – ${format.dateTime(b, { day: "numeric", month: "short" })}`;
    },
    /** "07:12" the same day, then "yesterday", "2 days ago" up to a week, then "23 Oct". */
    submitted(iso: string): string {
      const d = new Date(iso);
      const now = new Date();
      const days = daysBetween(isoOfInstant(d, zone), todayIso(zone, now));
      if (days <= 0) return format.dateTime(d, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone });
      if (days > 7) return format.dateTime(d, { day: "numeric", month: "short", timeZone: zone });
      return format.relativeTime(new Date(now.getTime() - days * DAY_MS), { now, unit: "day" });
    },
  }), [format, zone]);
}
