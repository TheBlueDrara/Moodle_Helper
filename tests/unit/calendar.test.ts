import { afterEach, expect, test } from 'vitest';
import { eventTitle, calendarEvents, fileName, icsText, type CalEvent } from '../../lib/calendar';
import type { Item } from '../../lib/moodle/items';
import type { Exam } from '../../lib/yedion/schedule';
import he from '../../public/_locales/he/messages.json';

const t = (key: string) => he[key as keyof typeof he].message;
const NOW = Date.parse('2027-01-10T08:00:00Z');
const hour = 3_600_000;
const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const item = (id: number, extra: Partial<Item> = {}): Item => ({
  id,
  kind: 'homework',
  title: `מטלה ${id}`,
  course: { id: 1, name: 'קורס' },
  at: NOW + 24 * hour,
  durationMs: 0,
  actionable: true,
  url: `https://moodle.example.ac.il/a?id=${id}`,
  ...extra,
});
const exam = (extra: Partial<Exam> = {}): Exam => ({
  start: NOW + 48 * hour,
  timed: true,
  course: '900001 מבוא',
  type: 'מבחן סופי',
  sitting: 'א',
  room: '101',
  ...extra,
});
const events = (items: Item[], exams: Exam[] = [], upcoming = exams) =>
  calendarEvents({ items, exams: { items: exams, readAt: NOW }, upcoming, now: NOW }, t);
const event = (extra: Partial<CalEvent> = {}): CalEvent => ({
  uid: 'u@moodle-helper',
  parts: [['', 'x']],
  at: NOW,
  allDay: false,
  description: '',
  ...extra,
});
const unfold = (text: string) => text.replace(/\r\n /g, '');
const lines = (extra: Partial<CalEvent> = {}) => unfold(icsText([event(extra)], NOW)).split('\r\n');

test('overdue, closed and meeting items are left out', () => {
  const result = events([
    item(1),
    item(2, { at: NOW - hour }),
    item(3, { at: NOW - hour, actionable: false }),
    item(4, { kind: 'meeting' }),
  ]);
  expect(result.tasks.map((e) => e.uid)).toEqual(['moodle-1@moodle-helper']);
  expect(result.overdue).toBe(true);
  expect(eventTitle(result.tasks[0]!)).toBe('הגשה: מטלה 1 · קורס');
  expect(result.tasks[0]!.location).toBeUndefined();
  expect(result.tasks[0]!.description.split('\n').at(-1)).toBe(
    'https://moodle.example.ac.il/a?id=1',
  );
});

test('exam title, room, and empty parts left out', () => {
  const [full, bare] = events(
    [],
    [exam(), exam({ sitting: '', type: '', room: 'טרם נקבע', timed: false })],
  ).exams;
  expect(eventTitle(full!)).toBe('מבחן: מבוא · מועד א · מבחן סופי');
  expect(full!.location).toBe('101');
  expect(full!.description).not.toContain(he.examNoRoom.message);
  expect(eventTitle(bare!)).toBe('מבחן: מבוא');
  expect(bare!.location).toBe('');
  expect(bare!.description).toContain(he.examNoRoom.message);
  expect(bare!.description).toContain(he.calAllDay.message);
  expect(icsText([bare!], NOW)).not.toContain('LOCATION');
});

test('exam IDs: duplicates are numbered over the whole list, a moved exam keeps its ID', () => {
  const passed = exam({ start: NOW - 90 * 24 * hour });
  const [first] = events([], [exam()]).exams;
  // The first of the two has passed: the second keeps its number.
  const list = [passed, exam()];
  expect(events([], list, [list[1]!]).exams[0]!.uid).toBe(first!.uid.replace('@', '-2@'));
  expect(events([], [exam({ start: NOW + 500 * hour })]).exams[0]!.uid).toBe(first!.uid);
  const both = events([], [exam(), exam()]).exams;
  expect(new Set(both.map((e) => e.uid)).size).toBe(2);
});

test('times are UTC in winter and summer, and timed events have no end', () => {
  for (const [at, stamp] of [
    ['2026-12-31T01:55:00+02:00', '20261230T235500Z'],
    ['2027-07-01T09:00:00+03:00', '20270701T060000Z'],
  ]) {
    const out = lines({ at: Date.parse(at!) });
    expect(out).toContain(`DTSTART:${stamp}`);
    expect(out).toContain('DTSTAMP:20270110T080000Z');
    expect(out.join('\n')).not.toMatch(/DTEND|DURATION/);
  }
});

test.each([
  ['a plain day', '2027-01-04T00:00:00+02:00', '20270104', '20270105'],
  ['the last day of a month', '2027-02-28T00:00:00+02:00', '20270228', '20270301'],
  ['the last day of a year', '2027-12-31T00:00:00+02:00', '20271231', '20280101'],
  ['the clocks going forward', '2027-03-26T00:00:00+02:00', '20270326', '20270327'],
  ['the clocks going back', '2027-10-31T00:00:00+03:00', '20271031', '20271101'],
])('all day, computer in Los Angeles: %s', (_, at, start, end) => {
  process.env.TZ = 'America/Los_Angeles';
  const out = lines({ at: Date.parse(at), allDay: true });
  expect(out).toContain(`DTSTART;VALUE=DATE:${start}`);
  expect(out).toContain(`DTEND;VALUE=DATE:${end}`);
});

test('text from the sites stays inside its value', () => {
  const title = 'a\\b; c, d\r\nEND:VEVENT\nBEGIN:VEVENT\re\u0000\u200f\u2067f';
  const out = lines({ parts: [['', title]], location: title, description: title });
  const value = 'a\\\\b\\; c\\, d\\nEND:VEVENT\\nBEGIN:VEVENT\\ne f';
  for (const name of ['SUMMARY', 'LOCATION', 'DESCRIPTION']) {
    expect(out).toContain(`${name}:${value}`);
  }
  expect(out.filter((line) => line === 'END:VEVENT')).toHaveLength(1);

  // In the preview, and so in the file, a title is one clean line.
  const [task] = events([item(1, { title: 'a;\nEND:VEVENT\u200f\u202ex' })]).tasks;
  expect(eventTitle(task!)).toBe('הגשה: a; END:VEVENTx · קורס');
});

test('CRLF, and lines folded at 75 bytes without cutting a character', () => {
  const title = `${'מבחן ארוך 🎓 '.repeat(20)}סוף`;
  const out = icsText([event({ parts: [['', title]] })], NOW);
  expect(out.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:')).toBe(true);
  expect(out.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n')).toBe(true);
  expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  for (const line of out.split('\r\n')) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(line.isWellFormed()).toBe(true);
  }
  expect(unfold(out)).toContain(`SUMMARY:${title}`);
});

test('the file name has the day in Israel', () => {
  expect(fileName(Date.parse('2026-12-23T23:00:00Z'))).toBe('moodle-calendar-2026-12-24.ics');
});
