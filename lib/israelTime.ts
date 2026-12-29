const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jerusalem',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
});

/** How far Israel's clock is ahead of UTC at this moment, in ms. */
function offset(at: number): number {
  const part = Object.fromEntries(clock.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year!, part.month! - 1, part.day, part.hour, part.minute) - at;
}

/** The calendar day in Israel at this moment, counted from 1970. */
export const israelDay = (at: number) => Math.floor((at + offset(at)) / 86_400_000);

/** The moment Israel's clocks show this time, in ms; undefined for an impossible one. */
export function israelTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): number | undefined {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const date = new Date(wall);
  const same =
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day && hour < 24 && minute < 60;
  // Twice, because the first guess may be on the other side of a daylight saving change.
  return same ? wall - offset(wall - offset(wall)) : undefined;
}

// Kept: making one is slow, and every redraw of the dashboard writes a hundred dates in a few forms.
const formats = new Map<string, Intl.DateTimeFormat>();

/** A date or time as Israel's clocks show it. */
export function israelDate(at: number, locale: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify([locale, options]);
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Jerusalem', ...options });
    formats.set(key, format);
  }
  return format.format(at);
}

/** The one form of a date with an hour: "Mon, 28 Dec, 20:15". */
export const dayAndTime = (at: number, locale: string) =>
  `${israelDate(at, locale, { weekday: 'short', day: 'numeric', month: 'short' })}, ${israelDate(at, locale, { hour: '2-digit', minute: '2-digit' })}`;

/** "tomorrow" and "Thu, 24 Dec", by the calendar day in Israel. */
export const dayWords = (at: number, now: number, locale: string) => ({
  day: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    israelDay(at) - israelDay(now),
    'day',
  ),
  date: israelDate(at, locale, { weekday: 'short', day: 'numeric', month: 'short' }),
});
