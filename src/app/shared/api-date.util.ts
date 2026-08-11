/**
 * Parsing for the timestamps the API returns.
 *
 * The backend records times with `datetime.utcnow()`, which serialises without a
 * timezone - `2026-08-11T19:46:56.215628`. JavaScript reads a date-time in that form as
 * *local* time, so every age came out shifted by the viewer's UTC offset: an event from
 * three hours ago read as five in a UTC+02:00 timezone. Treating a naive value as UTC
 * fixes that.
 *
 * Date-only values (`2026-08-11`) are a different case: they carry no time at all, and
 * the spec parses them as UTC midnight, which lands on the previous day for anyone west
 * of UTC. They are read as local midnight instead, which is what a purchase or warranty
 * date means to the person reading it.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
/** A trailing Z, or a +hh:mm / -hh:mm offset. */
const HAS_TIMEZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/** The instant a value refers to, or null when it is missing or unparseable. */
export function parseApiDate(value?: string | number | Date | null): Date | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  let normalized = text;
  if (DATE_ONLY.test(text)) {
    normalized = `${text}T00:00:00`;
  } else if (!HAS_TIMEZONE.test(text)) {
    // Naive value from the API: it is UTC, so say so.
    normalized = `${text.replace(' ', 'T')}Z`;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Milliseconds since the epoch, or 0 when there is no usable value. */
export function apiTimestamp(value?: string | number | Date | null): number {
  return parseApiDate(value)?.getTime() ?? 0;
}
