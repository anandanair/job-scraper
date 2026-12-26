/**
 * Validates whether an IANA timezone string is recognized by Intl.
 */
export function isValidTimezone(tz?: string | null): boolean {
  if (!tz) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a normalized, safe IANA timezone, defaulting to 'Asia/Singapore'.
 */
export function normalizeTimezone(tz?: string | null): string {
  if (tz && isValidTimezone(tz)) {
    return tz;
  }
  return "Asia/Singapore";
}

/**
 * Converts a given year, month (1-12), day, hour, and minute in a specific IANA timezone
 * into its exact UTC Date representation.
 */
export function zonedDateToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(guess);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
  const gh = get("hour") === 24 ? 0 : get("hour");
  const guessUtc = Date.UTC(get("year"), get("month") - 1, get("day"), gh, get("minute"));
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute);
  const diff = guessUtc - targetUtc;
  return new Date(guess.getTime() - diff);
}

/**
 * Extracts numeric date and time parts for a Date in a specific IANA timezone.
 */
export function getZonedParts(
  date: Date,
  timeZone: string
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") === 24 ? 0 : get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}
