/** Which lessons a board post says something changed about, from its title only. */
import { israelDay } from '../israelTime';
import { datesIn, isMarathon } from './marathons';
import type { Post } from './moodleClient';
import { topicOf } from './topics';

// Work, exams and office hours: their days say nothing about a lesson.
const OTHER = /הגש|מטל|תרגיל|עבוד|מבח[ןנ]|בחינ|בוח[ןנ]|בחנים|קבלה/;
// Not "מהיום".
const RELATIVE = /(?<![א-ת])[ול]?(היום|מחר)(?![א-ת])/g;
// Sunday first. A letter needs its geresh.
const WEEKDAY =
  /(?<![א-ת])[ושבלמכ]{0,2}יום\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|ששי|שבת|[א-ו](?=['׳]))(?![א-ת])/g;
const NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
// A weekday beside a date is that date, not a second day. "14.30" is an hour: no month 30.
const DATE = String.raw`\d{1,2}(?:[./](?:1[0-2]|0?[1-9])(?!\d)(?:[./]\d{2,4})?|-\d{1,2}-\d{2,4})`;
const DATE_AFTER = new RegExp(String.raw`^[\s,()–-]*(?:(?:ה|ב|ל|תאריך)[\s-]*)?${DATE}`);
const DATE_BEFORE = new RegExp(String.raw`${DATE}[\s,()–-]*$`);

/** The days (`israelDay`) the title names; none when it is not about a lesson's schedule. */
export function changeDays(title: string, postedAt: number | undefined): number[] {
  if (topicOf(title) !== 'dates' || isMarathon(title) || OTHER.test(title)) return [];
  const days = datesIn(title, postedAt).map(israelDay);
  if (postedAt === undefined) return days;
  const posted = israelDay(postedAt);
  for (const [, word] of title.matchAll(RELATIVE)) days.push(posted + (word === 'מחר' ? 1 : 0));
  for (const { 0: found, 1: name, index } of title.matchAll(WEEKDAY)) {
    if (DATE_BEFORE.test(title.slice(0, index))) continue;
    if (DATE_AFTER.test(title.slice(index + found.length))) continue;
    const weekday =
      name!.length === 1 ? 'אבגדהו'.indexOf(name!) : NAMES.indexOf(name!.replace('ששי', 'שישי'));
    // Day 0 of 1970 was a Thursday.
    days.push(posted + ((weekday - ((posted + 4) % 7) + 7) % 7));
  }
  return days;
}

export interface Change {
  title: string;
  url: string;
}

/** The newest of a course's posts about this day. */
export function changeOn(
  posts: Post[] | undefined,
  day: number,
  baseUrl: string,
): Change | undefined {
  const post = posts
    ?.filter((p) => changeDays(p.title, p.at).includes(day))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
  return post && { title: post.title, url: `${baseUrl}/mod/forum/discuss.php?d=${post.id}` };
}
