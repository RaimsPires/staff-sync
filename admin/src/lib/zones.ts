import { useSettings } from "@/store/settings";
import { useSites } from "@/store/sites";

/** The company's time zone (settings), for anything without a site of its own; UTC only when none is set. */
export const companyZone = (): string => useSettings.getState().values.tz || "UTC";

/** A site's time zone; the company's for a site the store does not know (yet). Outside React only. */
export const zoneOfSite = (siteId: string): string => useSites.getState().sites.find((s) => s.id === siteId)?.timezone || companyZone();

/** Every zone dates are read in: each site's and the company's. */
export const allZones = (): string[] => [companyZone(), ...useSites.getState().sites.map((s) => s.timezone).filter(Boolean)];
