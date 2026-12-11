import { useEffect, useMemo, useState } from "react";
import { todayIso } from "@/lib/dates";
import { useSites } from "@/store/sites";

/** A site's time zone; UTC for a site the store does not know. */
export const zoneOfSite = (siteId: string): string => useSites.getState().sites.find((s) => s.id === siteId)?.timezone ?? "UTC";

const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Current time, refreshed once a minute: enough to notice a day change. */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Today's date per site (in each site's zone), and the screen's reference "today": the latest of the given sites'
 * todays (the browser's when there are none), which date pickers and range labels use.
 */
export function useSiteToday(siteIds: string[]): { todayOf: (siteId: string) => string; today: string } {
  const sites = useSites((s) => s.sites);
  const minute = useMinute();
  // Keyed on the day strings, not the clock, so the result (and memos built on it) only change when a date does.
  const zones = useMemo(() => new Map(sites.map((s) => [s.id, s.timezone])), [sites]);
  const at = new Date(minute);
  const perZone = new Map(["UTC", ...zones.values()].map((z) => [z, todayIso(z, at)]));
  const todays = siteIds.filter((id) => zones.has(id)).map((id) => perZone.get(zones.get(id)!)!);
  const today = todays.length ? todays.reduce((a, b) => (a > b ? a : b)) : todayIso(browserZone(), at);
  const stamp = `${today}|${[...perZone].join(";")}`;
  return useMemo(
    () => ({ todayOf: (siteId: string) => perZone.get(zones.get(siteId) ?? "UTC") ?? perZone.get("UTC")!, today }),
    // `stamp` holds every date `perZone` gives, so the result changes only when one of them does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zones, stamp],
  );
}
