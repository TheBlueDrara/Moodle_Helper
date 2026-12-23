import { israelTime } from '../israelTime';

// D/M/Y with / . or - ; without a year only / or . (a dash would match ranges such as 10-12).
const DATE = /(?<!\d|\d[./-])(\d{1,2})([./-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d|[./-]\d)/g;
const EARLIEST = 30 * 24 * 60 * 60 * 1000;

/** Midnight in Israel of the date in a title such as "מרתון 24/12/26"; undefined without one. */
export function marathonDate(title: string, postedAt: number | undefined): number | undefined {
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
    if (date !== undefined) return date;
  }
  return undefined;
}

export function isMarathon(title: string): boolean {
  // The final nun becomes a regular one in מרתונים.
  return /מרתו[ןנ]/.test(title);
}
