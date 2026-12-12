/** Time zones a company or site can run on; the one list every picker draws from. */
export const EUROPE_TIMEZONES = ["Europe/Paris", "Europe/London", "Europe/Brussels", "Europe/Madrid", "Europe/Zurich"] as const;
export const AFRICA_TIMEZONES = [
  "Africa/Douala", "Africa/Abidjan", "Africa/Lagos", "Africa/Dakar", "Africa/Nairobi",
  "Africa/Johannesburg", "Africa/Cairo", "Africa/Casablanca", "Africa/Algiers", "Africa/Accra",
] as const;
export const OVERSEAS_TIMEZONES = ["Indian/Reunion", "America/Martinique", "America/Montreal"] as const;
export const ALL_TIMEZONES: string[] = [...EUROPE_TIMEZONES, ...AFRICA_TIMEZONES, ...OVERSEAS_TIMEZONES];
