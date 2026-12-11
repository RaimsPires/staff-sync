import { useEffect, useMemo, useState } from "react";
import { todayIso } from "@/lib/dates";
import { useSettings } from "@/store/settings";
import { useSites } from "@/store/sites";

export { zoneOfSite } from "@/lib/zones";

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
 * Today's date per site (in each site's zone; the company's zone for a site without one), and the screen's reference
 * "today": the latest of the given sites' todays (the company's when there are none), which date pickers and range
 * labels use.
 */
export function useSiteToday(siteIds: string[]): { todayOf: (siteId: string) => string; today: string } {
  const sites = useSites((s) => s.sites);
  const company = useSettings((s) => s.values.tz) || "UTC";
  const minute = useMinute();
  const zones = useMemo(() => new Map(sites.filter((s) => s.timezone).map((s) => [s.id, s.timezone])), [sites]);
  const at = new Date(minute);
  const perZone = new Map([company, ...zones.values()].map((z) => [z, todayIso(z, at)]));
  const todays = siteIds.filter((id) => zones.has(id)).map((id) => perZone.get(zones.get(id)!)!);
  const today = todays.length ? todays.reduce((a, b) => (a > b ? a : b)) : perZone.get(company)!;
  const stamp = `${today}|${[...perZone].join(";")}`;
  return useMemo(
    () => ({ todayOf: (siteId: string) => perZone.get(zones.get(siteId) ?? company)!, today }),
    // `stamp` holds every date `perZone` gives (and the company zone), so the result changes only when one does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zones, stamp],
  );
}
