const pad = (n: number) => String(n).padStart(2, "0");

/** Formats a calendar date as DD/MM/YYYY (UTC parts, so the day never shifts). */
export function formatDate(value: Date | string | number): string {
  const d = new Date(value);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

const CLOCK = {
  /** Clock times are shown in 24-hour form, as stored. */
  time: (value: string) => value,
  /** "08:00 – 17:00" -> "08:00–17:00". */
  range: (value: string) => value.split("–").map((part) => part.trim()).join("–"),
};

/** Clock formatting for times and time ranges. */
export function useClock() {
  return CLOCK;
}

/** Numeric date formatting (DD/MM/YYYY). */
export function useDateFormat() {
  return formatDate;
}
