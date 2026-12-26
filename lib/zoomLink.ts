/** The Zoom link of a virtual lesson, among the Zoom items of its course (docs/WEEK-ZOOM.md). */
import { israelDate, israelDay } from './israelTime';
import type { SearchItem } from './moodle/search';

export const isVirtual = (room = '') => /וי?רטואל/.test(room);

/** Also every lesson of a Sunday: they are all given by Zoom. */
export const byZoom = (start: number, room?: string) =>
  // Day 0 of the count was a Thursday.
  (israelDay(start) + 4) % 7 === 0 || isVirtual(room);

// "יום א", "יום א'", "ימי א' ו-ג'"; never the start of a word such as "יום אחד".
const DAYS = /(?:יום|ימי)\s+((?:[א-ו](?![א-ת])['׳]?(?:\s*(?:,|ו-?)?\s*)?)+)/g;
// The end of "19:30-21:00" is not when a lesson starts.
const RANGE_END = /(\d)\s*[-–]\s*\d{1,2}(?:[:.]?\d{2})?/g;
// "16", "16:00", "10.00", "1300"; not a part of a date or of a year such as "2027".
const TIME = /(?<![\d.:/])(\d{1,2})(?:[:.]\d{2}|00|15|30|45)?(?![\d.:/])/g;

const daysNamed = (name: string) =>
  [...name.matchAll(DAYS)].flatMap(([, list]) =>
    [...list!.matchAll(/(?<![א-ת])[א-ו](?![א-ת])/g)].map(([letter]) => 'אבגדהו'.indexOf(letter)),
  );

const notLessons = (name: string) =>
  /שע(?:ת|ות)\s+ה?קבלה/.test(name) ||
  // "הקלטות התרגול" holds recordings; "כניסה לשיעורים והקלטות" is the way in.
  /^\s*ה?הקלט/.test(name) ||
  (/הקלט(?:ה|ות)/.test(name) && !/שיעור|שעור|הרצא|תרגול/.test(name));

/**
 * What the join button of a Zoom item's page opens, so one press enters the class. Too early, Moodle
 * itself leads back to that page and says when. Any other address stays as it is.
 */
export const joinUrl = (url: string) =>
  url.replace(/\/mod\/zoom\/view\.php(?=\?id=\d+$)/, '/mod/zoom/loadmeeting.php');

/** Undefined unless exactly one item fits: never a guess. */
export function zoomLink(items: SearchItem[], start: number): string | undefined {
  const day = (israelDay(start) + 4) % 7;
  const open = items
    // A locked or hidden one leads to the course page instead.
    .filter((i) => i.module === 'zoom' && /\/mod\/zoom\/view\.php\?id=\d+$/.test(i.url))
    .filter((i) => !notLessons(i.name))
    .map((i) => ({ ...i, days: daysNamed(i.name) }))
    .filter((i) => !i.days.length || i.days.includes(day));
  const named = open.filter((i) => i.days.length);
  let found = named.length ? named : open;
  if (found.length > 1) {
    const hour = Number(israelDate(start, 'en-GB', { hour: '2-digit', hourCycle: 'h23' }));
    found = found.filter(({ name }) =>
      [...name.replace(RANGE_END, '$1').matchAll(TIME)].some(([, h]) => Number(h) === hour),
    );
  }
  return found.length === 1 ? found[0]!.url : undefined;
}
