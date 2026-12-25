import { expect, test } from 'vitest';
import {
  SEMESTER_HEADERS,
  SEMESTER_ROWS,
  semestersPage,
  type SemesterRow,
} from '../fixtures/yedionPage';
import {
  readExams,
  readSemesters,
  readLessons,
  examSoon,
  noRoomsYet,
  withChanges,
  examChange,
  examMark,
  type Exam,
} from '../../lib/yedion/schedule';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const utc = (iso: string) => Date.parse(iso);
const cols = (cells: string[]) => cells.map((c) => `<div class="col">${c}</div>`).join('');

const LESSON_HEADER = ['תאריך ושעה', 'כותרת', 'כיתה'];
const lessons = (rows: string[][], header = LESSON_HEADER) =>
  parse(`<div class="PrintAsBox Table container TimeTable_tbl" role="table">
${[header, ...rows, ['<button type="button">מעבר ליומן אישי</button>']]
  .map((row) => `<div class="row">${cols(row)}</div>`)
  .join('')}</div>`);

test('reads lessons in Israel time, winter and summer', () => {
  const page = lessons([
    [
      '25/12/2026 08:00 - 10:30',
      '<span class="Label03">מבוא לדוגמאות גב` פלונית</span>',
      '305ב בניין ב',
    ],
    ['05/07/2027 14:00 - 15:00', 'ניתוח בדיות', ''],
  ]);
  expect(readLessons(page)).toEqual([
    {
      start: utc('2026-12-25T06:00:00Z'),
      end: utc('2026-12-25T08:30:00Z'),
      title: "מבוא לדוגמאות גב' פלונית",
      room: '305ב בניין ב',
    },
    {
      start: utc('2027-07-05T11:00:00Z'),
      end: utc('2027-07-05T12:00:00Z'),
      title: 'ניתוח בדיות',
      room: '',
    },
  ]);
});

test('tells no lessons, another page and a changed table apart', () => {
  expect(readLessons(lessons([]))).toEqual([]);
  expect(readLessons(parse('<p>דף אחר</p>'))).toBeUndefined();
  // The real page starts like this and is filled in a second later.
  expect(readLessons(parse('<div class="TimeTable_tbl"></div>'))).toBeUndefined();
  expect(readLessons(lessons([], ['אחר', 'כותרת', 'כיתה']))).toBe('unreadable');
  for (const when of ['25/12/2026', '31/02/2027 08:00 - 10:00', '25/12/2026 08:00 - 25:00'])
    expect(readLessons(lessons([[when, 'x', 'y']]))).toBe('unreadable');
  // Another way of writing dates must not look like "no lessons".
  expect(readLessons(lessons([['25.12.2026 08:00 - 10:00', 'x', 'y']]))).toBe('unreadable');
});

const EXAM_HEADERS = [
  'מועד',
  'קוד קורס',
  'שם קורס',
  'שם המרצה',
  'ביה"ס/חוג',
  'סוג מקצוע',
  'תאריך אחרון לפתיחת מחברות',
  'תאריך',
  'שעת התחלה',
  'חדר בחינה',
  'מספר נבחן',
  'תאריך אחרון להגשת ערעור',
  'סטטוס רישום',
];
const exam = (date: string, time: string, room = 'טרם נקבע') => [
  'א`',
  '900001',
  'מבוא לדוגמאות',
  'ד``ר פלונית',
  'חוג לבדיות',
  'מבחן סופי',
  '01/01/2027',
  date,
  time,
  room,
  '777777',
  '',
  'רשום',
];
const exams = (rows: string[][], headers = EXAM_HEADERS) =>
  parse(`<h2>תוכנית בחינות והגשות</h2><div class="Table">
<div class="Th row">${cols(headers)}</div>
${rows
  .map(
    (row) =>
      `<div class="Father Tr row">${cols(row.map((v, i) => `<span class="LabelIn">${headers[i]}:</span> ${v}`))}</div>`,
  )
  .join('')}</div>`);

test('reads exams, with and without a time, and never the examinee number', () => {
  const read = readExams(
    exams([exam('05/01/2027', '16:00'), exam('05/07/2027', '', '101'), exam('', '09:00')]),
  );
  const same = { course: 'מבוא לדוגמאות', type: 'מבחן סופי', sitting: "א'" };
  expect(read).toEqual([
    { ...same, start: utc('2027-01-05T14:00:00Z'), timed: true, room: 'טרם נקבע' },
    { ...same, start: utc('2027-07-04T21:00:00Z'), timed: false, room: '101' },
  ]);
  expect(JSON.stringify(read)).not.toContain('777777');
});

test('tells the exams form, another page and a changed table apart', () => {
  expect(readExams(parse('<h2>תוכנית בחינות והגשות</h2><form></form>'))).toBeUndefined();
  expect(readExams(parse('<h2>אחר</h2><div class="Table"></div>'))).toBeUndefined();
  expect(readExams(exams([]))).toEqual([]);
  const renamed = EXAM_HEADERS.map((h) => (h === 'תאריך' ? 'אחר' : h));
  expect(readExams(exams([], renamed))).toBe('unreadable');
  expect(readExams(exams([exam('31/02/2027', '16:00')]))).toBe('unreadable');
  // Another way of writing dates, or one more wrapper, must not look like "no exams".
  expect(readExams(exams([exam('05.01.2027', '16:00')]))).toBe('unreadable');
  const wrapped = exams([exam('05/01/2027', '16:00')]);
  const row = wrapped.querySelector('.Father')!;
  row.replaceWith(Object.assign(wrapped.createElement('div'), { innerHTML: row.outerHTML }));
  expect(readExams(wrapped)).toBe('unreadable');
});

test('rooms are said once only from two exams with none known', () => {
  expect(noRoomsYet([{ room: '' }])).toBe(false);
  expect(noRoomsYet([{ room: '' }, { room: 'טרם נקבע' }])).toBe(true);
  expect(noRoomsYet([{ room: '' }, { room: '101' }])).toBe(false);
});

test('an exam is soon up to three calendar days ahead', () => {
  const now = Date.parse('2027-01-10T21:00:00Z'); // 23:00 in Israel
  expect(examSoon(Date.parse('2027-01-13T21:59:00Z'), now)).toBe(true);
  expect(examSoon(Date.parse('2027-01-13T22:01:00Z'), now)).toBe(false);
});

const NOW = utc('2027-01-10T10:00:00Z');
const DAY = 86_400_000;
const plan = (extra: Partial<Exam> = {}): Exam => ({
  start: utc('2027-01-20T14:00:00Z'),
  timed: true,
  course: 'קורס',
  type: 'בחינה',
  sitting: 'א',
  room: '101',
  ...extra,
});
/** What the screen says after the list went from `older` to `newer`. */
const labels = (older: Partial<Exam>, newer: Partial<Exam>) => {
  const [exam] = withChanges([plan(older)], [plan(newer)], NOW);
  return [examChange(exam!, NOW), examMark(exam!, NOW)];
};
const none = { date: undefined, room: undefined };

test.each([
  [{ room: 'טרם נקבע' }, {}, { ...none, room: 'examRoomSet' }, undefined],
  [{}, { room: '202' }, { ...none, room: 'examRoomChanged' }, 'examRoomChanged'],
  [{}, { room: 'טרם נקבע' }, { ...none, room: 'examRoomChanged' }, 'examRoomChanged'],
  [{ room: '' }, { room: 'טרם נקבע' }, {}, undefined],
  [{ timed: false }, {}, { ...none, date: 'examTimeSet' }, undefined],
  [
    {},
    { start: plan().start + 3_600_000 },
    { ...none, date: 'examTimeChanged' },
    'examTimeChanged',
  ],
  [
    {},
    { start: plan().start + DAY, room: '202' },
    { date: 'examDateChanged', room: 'examRoomChanged' },
    'examDateChanged',
  ],
])('exam from %j to %j', (older, newer, change, mark) => {
  expect(labels(older, newer)).toEqual([change, mark]);
});

test('the two ways of saying "no room yet" are not a change', () => {
  const [exam] = withChanges([plan({ room: '' })], [plan({ room: 'טרם נקבע' })], NOW);
  expect(exam).not.toHaveProperty('was');
});

test('two exams with one key are not compared, in either list', () => {
  const two = [plan(), plan({ room: '103' })];
  expect(withChanges(two, [plan({ room: '202' })], NOW)[0]).not.toHaveProperty('was');
  expect(withChanges([plan()], two, NOW).some((e) => e.was)).toBe(false);
  // Another sitting is another exam.
  expect(withChanges([plan()], [plan({ sitting: 'ב', room: '202' })], NOW)[0]!.was).toBeUndefined();
});

test('what it was stays, is replaced, goes back, and gets old', () => {
  const read = (older: Exam[], room: string, days = 0) =>
    withChanges(older, [plan({ room })], NOW + days * DAY);
  const changed = read([plan()], '202');
  expect(changed[0]!.was).toMatchObject({ room: '101', at: NOW });
  expect(read(changed, '202', 1)[0]!.was).toEqual(changed[0]!.was);
  expect(read(changed, '303', 1)[0]!.was).toMatchObject({ room: '202', at: NOW + DAY });
  expect(read(changed, '101', 1)[0]).not.toHaveProperty('was');
  expect(read(changed, '202', 13)[0]!.was).toBeDefined();
  expect(examMark(changed[0]!, NOW + 13 * DAY)).toBe('examRoomChanged');
  expect(examMark(changed[0]!, NOW + 14 * DAY)).toBeUndefined();
  expect(read(changed, '202', 14)[0]).not.toHaveProperty('was');
});

const semesters = (html: string) =>
  readSemesters(new DOMParser().parseFromString(html, 'text/html'));

test('the timetable list: both semesters, hours start first, and the special values', () => {
  const none = { site: 'קמפוס לדוגמה', tutorial: false, online: false, overlap: false };
  expect(semesters(semestersPage())).toStrictEqual([
    {
      ...none,
      semester: 'א',
      course: 'מבוא לדוגמאות',
      online: true,
      day: 0,
      from: '16:00',
      to: '19:15',
      room: '',
    },
    {
      ...none,
      semester: 'ב',
      course: 'ניתוח בדיות',
      day: 1,
      from: '09:00',
      to: '11:45',
      room: '305ב',
    },
    {
      ...none,
      semester: 'ב',
      course: 'ניתוח בדיות',
      tutorial: true,
      overlap: true,
      day: 1,
      from: '11:00',
      to: '13:00',
      room: '',
    },
    { ...none, semester: 'ב', course: 'סדנה לדוגמה', online: true, day: 1, room: '' },
    { ...none, semester: 'ב', course: 'פרויקט לדוגמה', online: true, room: '' },
  ]);
});

test('the timetable list: not this page, a missing column, an unreadable day', () => {
  expect(semesters('<h2>אחר</h2><div class="Table"></div>')).toBeUndefined();
  expect(semesters('<h2>רשימת מערכת שעות</h2><form></form>')).toBeUndefined();
  const renamed = SEMESTER_HEADERS.map((h) => (h === 'חדר' ? 'אולם' : h));
  expect(semesters(semestersPage(SEMESTER_ROWS, renamed))).toBe('unreadable');
  expect(semesters(semestersPage([]))).toBe('unreadable');
  const odd: SemesterRow = ['ב', 'קורס', 'שעור', 'ימי שני ורביעי', ''];
  expect(semesters(semestersPage([...SEMESTER_ROWS, odd]))).toBe('unreadable');
});

test('the timetable list: every day of the week, as the site writes it', () => {
  const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const rows = days.map((d): SemesterRow => ['ב', 'קורס', 'שעור', `יום ${d} 10:30 - 08:00`, '']);
  const read = semesters(semestersPage(rows));
  expect(Array.isArray(read) && read.map((l) => l.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
});
