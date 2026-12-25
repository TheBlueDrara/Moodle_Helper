/** Tests that only a course's Moodle announces (docs/MOODLE-TESTS.md). Titles only. */
import { israelDay } from '../israelTime';
import { datesIn, isMarathon } from './marathons';
import type { Post } from './moodleClient';
import { words } from './topics';
import { isOpen, type Activity } from './tracker';

export interface MoodleTest<C = { id: number; name: string; fullName?: string }> {
  course: C;
  /** "בוחן 2" or "בוחן" */
  name: string;
  number?: number;
  /** `israelDay(start)` */
  day: number;
  /** A task's deadline; a post's day at midnight. */
  start: number;
  /** A task only: the hour is known. */
  timed: boolean;
  source: 'post' | 'task';
  url: string;
}

const WORD = '(בוחן|מבחן|בחינה)';
const TEST = words(WORD);
const TASK = new RegExp(String.raw`^\s*ה?${WORD}(?![א-ת])`);
// Not part of a date.
const NUMBER = /^[\s-]*(\d{1,2})(?!\d|[./-]\d)/;
// Grades, office hours, review, practice, preparing, "before": their dates are not the test's.
const NEVER =
  /ציו[ןנ]|תוצאות|ערעור|שע(?:ת|ות) (?:ה)?קבלה|תגבור|חזרה|שיעורי? עזר|לתרגול|תרגילי|דוגמ|מתכונת|הכנה|להתכונ|לפני|לקראת/;
const CANCELLED = /בוטל|ביטול|מתבטל|לא [מית]תקיי?[םמ]/;
const MOVED = /נדח|דחיי?ת|הוקדם|הוקדמ|הקדמת|(?:שינוי|עדכון) ב?(?:מועד|תאריך)|מועד חדש|הועבר|עבר ל/;
// "ל-10.1", "ליום ראשון 10.1"
const TO = /(?<![א-ת])ו?ל[\s-]*(?:(?:ה|תאריך|יום (?:[א-ו]['׳]|[א-ת]+))[\s,-]*)*(?=\d)/g;
const FROM = /(?<![א-ת])מ(?:תאריך|ה)?[\s-]*\d/;

/** The test a title names, if it is about one at all. */
function read(title: string, match: RegExpExecArray | null) {
  if (!match || NEVER.test(title) || isMarathon(title)) return undefined;
  const number = NUMBER.exec(title.slice(match.index + match[0].length))?.[1];
  const n = number ? Number(number) : undefined;
  return { number: n, name: n === undefined ? match[1]! : `${match[1]} ${n}` };
}

/** `moves`: it replaces what was said before, also without a date. */
function readDate(title: string, at: number | undefined): { moves: boolean; date?: number } {
  if (CANCELLED.test(title)) return { moves: true };
  const dates = datesIn(title, at);
  const only = dates.length === 1 ? dates[0] : undefined;
  if (!MOVED.test(title)) return { moves: false, date: only };
  const to = [...title.matchAll(TO)].at(-1);
  if (to) return { moves: true, date: datesIn(title.slice(to.index + to[0].length), at)[0] };
  return { moves: true, date: FROM.test(title) ? undefined : only };
}

/** The tests ahead, today included, soonest first and those with an hour first in their day. */
export function moodleTests<
  C extends { id: number; name: string; activities: Activity[]; posts?: Post[] },
>(courses: C[], baseUrl: string, now: number): MoodleTest<C>[] {
  const found = courses.flatMap((course) => {
    const posts = [...(course.posts ?? [])]
      .sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.id - b.id)
      .flatMap(({ id, title, at }) => {
        const test = read(title, TEST.exec(title));
        if (!test) return [];
        const { moves, date } = readDate(title, at);
        if (!moves && date === undefined) return [];
        const url = `${baseUrl}/mod/forum/discuss.php?d=${id}`;
        return [{ ...test, moves, date, url }];
      });
    // The newest message of each number.
    const numbered = new Map(posts.filter((p) => p.number !== undefined).map((p) => [p.number, p]));
    const plain = posts.filter((p) => p.number === undefined);
    const current = plain.slice(Math.max(0, plain.map((p) => p.moves).lastIndexOf(true)));

    const tests: MoodleTest<C>[] = [];
    const add = (
      { name, number }: { name: string; number?: number },
      start: number,
      source: MoodleTest['source'],
      url: string,
    ) =>
      tests.push({
        course,
        name,
        number,
        day: israelDay(start),
        start,
        timed: source === 'task',
        source,
        url,
      });
    for (const activity of course.activities) {
      const { title, due, url } = activity;
      const test = read(title, TASK.exec(title));
      if (!test || due === undefined || due < now || !isOpen(activity, now)) continue;
      const post = test.number === undefined ? undefined : numbered.get(test.number);
      // A message that moved the test to another day, or away, knows better than the task.
      if (post?.moves && (post.date === undefined || israelDay(post.date) !== israelDay(due))) {
        continue;
      }
      numbered.delete(test.number);
      add(test, due, 'task', url);
    }
    for (const post of numbered.values()) {
      if (post.date !== undefined) add(post, post.date, 'post', post.url);
    }
    // Without a number, a day that is already there says nothing new.
    for (const post of current) {
      const { date } = post;
      if (date !== undefined && !tests.some((t) => t.day === israelDay(date))) {
        add(post, date, 'post', post.url);
      }
    }
    return tests;
  });
  const today = israelDay(now);
  return found
    .filter((t) => t.day >= today)
    .sort((a, b) => a.day - b.day || Number(b.timed) - Number(a.timed) || a.start - b.start);
}
