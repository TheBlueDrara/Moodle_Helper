import { afterEach, expect, test, vi } from 'vitest';
import { israelDate, israelTime } from '../../lib/israelTime';
import { moodleTests } from '../../lib/moodle/moodleTests';
import type { Activity } from '../../lib/moodle/tracker';
import { buildTabs } from '../../lib/tabs';

afterEach(() => vi.unstubAllEnvs());

const BASE = 'https://moodle.example.ac.il';
const at = (day: number, month: number, year = 2027, hour = 0) =>
  israelTime(year, month, day, hour)!;
const POSTED = at(20, 12, 2026, 9);
const NOW = at(21, 12, 2026, 9);

/** Each title is posted a minute after the one before it. */
const course = (titles: string[], activities: Activity[] = []) => ({
  id: 1,
  name: 'קורס לדוגמה',
  activities,
  posts: titles.map((title, i) => ({ id: i + 1, title, at: POSTED + i * 60_000 })),
});
const task = (title: string, due: number, status = 'טרם הוגש'): Activity => ({
  id: 50,
  kind: 'assign',
  title,
  url: `${BASE}/mod/assign/view.php?id=50`,
  due,
  status,
});
const read = (titles: string[], activities?: Activity[], now = NOW) =>
  moodleTests([course(titles, activities)], BASE, now).map((t) => {
    const date = israelDate(t.start, 'en-GB', { day: 'numeric', month: 'numeric' });
    return `${t.name} ${date.replace(/(^|\/)0/g, '$1')}`;
  });

test('a moved test from a message, into the next year, with a link to the message', () => {
  const [found] = moodleTests([course(['בוחן 2 נדחה ל-10.1'])], BASE, NOW);
  expect(found).toMatchObject({
    name: 'בוחן 2',
    number: 2,
    start: at(10, 1),
    timed: false,
    source: 'post',
    url: `${BASE}/mod/forum/discuss.php?d=1`,
  });
});

test.each([
  ['הנחיות לבוחן 01.12.26', ['בוחן 1/12']],
  ['הבהרה בנוגע לבוחן 1/12/26', ['בוחן 1/12']],
  ['בוחן 2 נדחה מ-3.1 ל-10.1', ['בוחן 2 10/1']],
  ['מבחן 1 הוקדם מ3.1 ליום ראשון 10.1', ['מבחן 1 10/1']],
  ['בוחן 2 נדחה', []],
  ['בוחן 2 נדחה מ-3.1', []],
  ['בוחן 2 ב-3.1 בוטל', []],
  ['בוחן ב-3.1 או ב-10.1', []],
  ['הכנה לבוחן 2 3.1', []],
  ['ציוני בוחן 1 פורסמו 3.1', []],
  ['שעת קבלה לפני בוחן 1 - 2.1 יום רביעי בשעה 20.00', []],
  ['מועדי הבחנים בקורס 3.1', []],
  ['לקראת בוחן 1: בחנים לתרגול 3.1', []],
  ['מבחנים ובחנים לדוגמה עלו למודל 3.1', []],
  ['מרתון לבוחן 2 3.1', []],
  ['מבחנה 3.1', []],
  ['אבחנה 3.1', []],
])('reading "%s"', (title, expected) => {
  expect(read([title], [], at(1, 11, 2026))).toEqual(expected);
});

test('the newest message of a number wins, also one without a date', () => {
  expect(read(['בוחן 2 ב-3.1', 'בוחן 2 נדחה ל-10.1'])).toEqual(['בוחן 2 10/1']);
  expect(read(['בוחן 2 ב-3.1', 'בוחן 2 בוטל'])).toEqual([]);
  expect(read(['בוחן 2 ב-3.1', 'בוחן 2 נדחה'])).toEqual([]);
  // Saying something about it, with no date, changes nothing.
  expect(read(['בוחן 2 ב-3.1', 'חומר לבוחן 2'])).toEqual(['בוחן 2 3/1']);
});

test('without a number only a move or a cancel replaces the earlier ones', () => {
  expect(read(['בוחן ב-3.1', 'בוחן ב-10.1'])).toEqual(['בוחן 3/1', 'בוחן 10/1']);
  expect(read(['בוחן ב-3.1', 'הבוחן נדחה ל-10.1'])).toEqual(['בוחן 10/1']);
  expect(read(['בוחן ב-3.1', 'הבוחן בוטל'])).toEqual([]);
});

test('past ones are hidden and today is shown', () => {
  expect(read(['בוחן 1 ב-20.12', 'בוחן 2 ב-21.12'])).toEqual(['בוחן 2 21/12']);
});

test('a task with a test title counts while open and ahead', () => {
  const due = at(10, 1, 2027, 23);
  const [found] = moodleTests([course([], [task('בוחן 2 - הגשה', due)])], BASE, NOW);
  expect(found).toMatchObject({ name: 'בוחן 2', timed: true, source: 'task', start: due });
  expect(read([], [task('בוחן 2', due, 'הוגש למתן ציון')])).toEqual([]);
  expect(read([], [{ ...task('בוחן 2', due), finished: true }])).toEqual([]);
  expect(read([], [task('בוחן 2', NOW - 1000)])).toEqual([]);
  expect(read([], [task('בוחן לתרגול', due)])).toEqual([]);
  expect(read([], [task('תרגיל לבוחן', due)])).toEqual([]);
});

test('a task and a message of one number are one test', () => {
  const tenth = task('בוחן 2', at(10, 1, 2027, 23));
  expect(read(['בוחן 2 ב-10.1'], [tenth])).toEqual(['בוחן 2 10/1']);
  // Another day: the task, unless the message moved it.
  expect(read(['בוחן 2 ב-3.1'], [tenth])).toEqual(['בוחן 2 10/1']);
  expect(read(['בוחן 2 נדחה ל-17.1'], [tenth])).toEqual(['בוחן 2 17/1']);
  expect(read(['בוחן 2 בוטל'], [tenth])).toEqual([]);
  expect(read(['בוחן ב-10.1'], [tenth])).toEqual(['בוחן 2 10/1']);
});

const exam = (start: number, name = 'קורס לדוגמה') => ({
  start,
  timed: true,
  course: name,
  type: 'מבחן',
  sitting: 'א',
  room: '',
});
const tabsWith = (items?: ReturnType<typeof exam>[]) =>
  buildTabs(
    {
      baseUrl: BASE,
      courses: [course(['בוחן 2 נדחה ל-10.1']), { ...course([]), id: 2, name: 'קורס אחר' }],
      exams: items && { readAt: NOW, items },
      news: [],
      known: [],
    },
    NOW,
  );

test('an exam of מידע-נט for that course and day stands alone', () => {
  expect(tabsWith([exam(at(10, 1, 2027, 9))]).told).toEqual([]);
  expect(tabsWith([exam(at(10, 1, 2027, 9), 'קורס אחר')]).told).toHaveLength(1);
});

test('the next exam: the told test only when earlier, and the list was loaded', () => {
  const line = (items?: ReturnType<typeof exam>[]) => {
    const { exam, told } = tabsWith(items).line;
    return [!!exam, !!told];
  };
  expect(line([])).toEqual([false, true]);
  expect(line([exam(at(17, 1, 2027, 9))])).toEqual([false, true]);
  expect(line([exam(at(3, 1, 2027, 9))])).toEqual([true, false]);
  expect(line([exam(at(10, 1, 2027, 9), 'קורס אחר')])).toEqual([true, false]);
  expect(line(undefined)).toEqual([false, false]);
});
