import { expect, test } from 'vitest';
import { readExams, readLessons, examSoon, noRoomsYet } from '../../lib/yedion/schedule';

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
