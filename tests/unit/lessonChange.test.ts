import { describe, expect, test } from 'vitest';
import { israelDay } from '../../lib/israelTime';
import { changeDays, changeOn } from '../../lib/moodle/lessonChange';
import type { Tracker } from '../../lib/moodle/tracker';
import { buildTabs } from '../../lib/tabs';

const at = (iso: string) => Date.parse(iso);
/** A Sunday. */
const NOW = at('2027-01-10T12:00:00+02:00');
/** `israelDay` of a day in January 2027. */
const jan = (day: number) =>
  israelDay(at(`2027-01-${String(day).padStart(2, '0')}T12:00:00+02:00`));
const days = (title: string, posted: number | undefined = NOW) => changeDays(title, posted);

test.each([
  ['ביטול שיעור 14.1', [14]],
  ['שינוי חדר ביום שלישי', [12]],
  ["ביטול השיעור ביום ג'", [12]],
  ['ביטול השיעור ביום ג׳', [12]],
  // The day of posting itself.
  ['ביטול שיעור ביום ראשון', [10]],
  ['שינוי שעה: ליום חמישי 21.1', [21]],
  ['שינוי שעה: 21.1 (יום חמישי)', [21]],
  ['ביטול שיעור ביום חמישי, ה-21.1', [21]],
  ['השיעור מ-12.1 נדחה ליום חמישי', [12, 14]],
  // An hour is not a date.
  ['שינוי שעה ביום שלישי 14.30', [12]],
  ['14.30 ביום שלישי - שינוי שעה', [12]],
  ['ביטול שיעור ביום שני וביום רביעי', [11, 13]],
  ['היום ומחר לא מתקיים שיעור', [10, 11]],
  ['תזכורת - היום לא מתקיים שיעור בזום אלא שיעור מוקלט', [10]],
  // Not a change of a lesson.
  ['הארכת הגשה ליום שלישי', []],
  ['שינוי שעת הקבלה ליום חמישי 14.1', []],
  ['שינוי מועד המבחן ליום שלישי', []],
  ['עדכון מועד מבחנים 14.1', []],
  ['שינוי שעה במרתון 14.1', []],
  // Not about the schedule, or no day.
  ['שיעור ביום שלישי', []],
  ['ביטול שיעור', []],
  ['ביטול השיעור מהיום', []],
])('%s', (title, expected) => {
  expect(days(title).sort()).toEqual(expected.map(jan).sort());
});

test('today and tomorrow are counted by the calendar day in Israel', () => {
  const late = at('2027-01-10T23:30:00+02:00');
  const early = at('2027-01-11T00:30:00+02:00');
  expect(days('היום אין שיעור - ביטול', late)).toEqual([jan(10)]);
  expect(days('היום אין שיעור - ביטול', early)).toEqual([jan(11)]);
  expect(days('מחר לא יתקיים שיעור', late)).toEqual([jan(11)]);
});

test('without a posting time, only a full date is a day', () => {
  expect(changeDays('ביטול שיעור 14.1.2027', undefined)).toEqual([jan(14)]);
  expect(changeDays('ביטול שיעור 14.1', undefined)).toEqual([]);
  expect(changeDays('ביטול שיעור ביום שלישי', undefined)).toEqual([]);
});

test('a weekday posted last week is last week', () => {
  expect(days('ביטול שיעור ביום שלישי', at('2027-01-03T12:00:00+02:00'))).toEqual([jan(5)]);
});

test('a weekday before the posting weekday is in the next week', () => {
  // Posted on Thursday the 14th.
  expect(days('ביטול שיעור ביום שני', at('2027-01-14T12:00:00+02:00'))).toEqual([jan(18)]);
});

test('the newest of several posts, with its link', () => {
  const posts = [
    { id: 1, title: 'ביטול שיעור ביום שלישי', at: NOW - 1000 },
    { id: 2, title: 'שינוי חדר 12.1', at: NOW },
    { id: 3, title: 'ביטול שיעור 12.1.2027' },
  ];
  expect(changeOn(posts, jan(12), 'https://m')).toEqual({
    title: 'שינוי חדר 12.1',
    url: 'https://m/mod/forum/discuss.php?d=2',
  });
  expect(changeOn(posts, jan(13), 'https://m')).toBeUndefined();
});

describe('on the lessons', () => {
  const course = (id: number, name: string, title?: string): Tracker['courses'][number] => ({
    id,
    name,
    activities: [],
    posts: title ? [{ id: 7, title, at: NOW }] : [],
  });
  const lesson = (title: string, start: string) => ({
    title,
    start: at(start),
    end: at(start) + 3_600_000,
    room: '101',
  });
  const marks = (items: ReturnType<typeof lesson>[]) => {
    const { week } = buildTabs(
      {
        baseUrl: 'https://m',
        courses: [course(1, 'אלגברה', 'היום לא מתקיים שיעור'), course(2, 'לוגיקה')],
        lessons: { items, readAt: NOW },
        news: [],
        known: [],
      },
      NOW,
    );
    return week.blocks.flatMap((b) => [...b.lessons, ...b.later].map((s) => !!s.change));
  };

  test('every lesson of that course on that day, and no other', () => {
    expect(
      marks([
        lesson('אלגברה', '2027-01-10T13:00:00+02:00'),
        lesson('אלגברה', '2027-01-10T16:00:00+02:00'),
        lesson('אלגברה', '2027-01-11T13:00:00+02:00'),
      ]),
    ).toEqual([true, true, false]);
    // Another course, and one that matches no Moodle course.
    expect(marks([lesson('לוגיקה', '2027-01-10T13:00:00+02:00')])).toEqual([false]);
    expect(marks([lesson('פיזיקה', '2027-01-10T13:00:00+02:00')])).toEqual([false]);
  });

  test('a finished lesson is not there to mark', () => {
    expect(marks([lesson('אלגברה', '2027-01-10T09:00:00+02:00')])).toEqual([]);
  });
});
