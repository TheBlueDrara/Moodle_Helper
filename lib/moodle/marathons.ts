import { israelDay, israelTime } from '../israelTime';

// D/M/Y with / . or - ; without a year only / or . (a dash would match ranges such as 10-12).
const DATE = /(?<!\d|\d[./-])(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d|[./-]\d)/g;
const EARLIEST = 30 * 24 * 60 * 60 * 1000;

// Alone: not "מהיום".
const RELATIVE = /(?<![א-ת])(היום|מחר)(?![א-ת])/;

/** Midnight in Israel of every date in a title, in the title's order. */
export function datesIn(title: string, postedAt: number | undefined): number[] {
  const dates: number[] = [];
  for (const [, day, separator, month, year] of title.matchAll(DATE)) {
    let date: number | undefined;
    if (year) {
      date = israelTime(Number(year) + (year.length === 2 ? 2000 : 0), Number(month), Number(day));
    } else if (separator !== '-' && postedAt !== undefined) {
      const posted = new Date(postedAt).getUTCFullYear();
      date = [posted - 1, posted, posted + 1]
        .map((y) => israelTime(y, Number(month), Number(day)))
        .find((d) => d !== undefined && d >= postedAt - EARLIEST);
    }
    if (date !== undefined) dates.push(date);
  }
  return dates;
}

/**
 * The first date in a title such as "מרתון 24/12/26", or that of "היום" and "מחר" counted from the
 * posting day; undefined without any.
 */
export function marathonDate(title: string, postedAt: number | undefined): number | undefined {
  const [date] = datesIn(title, postedAt);
  if (date !== undefined) return date;
  const word = RELATIVE.exec(title)?.[1];
  if (!word || postedAt === undefined) return undefined;
  const day = new Date((israelDay(postedAt) + (word === 'מחר' ? 1 : 0)) * 86_400_000);
  return israelTime(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
}

export function isMarathon(title: string): boolean {
  // The final nun becomes a regular one in מרתונים.
  return /מרתו[ןנ]/.test(title);
}
