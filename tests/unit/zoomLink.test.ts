import { expect, test } from 'vitest';
import { byZoom, joinUrl, zoomLink } from '../../lib/zoomLink';

const at = (time: string) => Date.parse(`2027-01-${time}:00+02:00`);
/** A Sunday evening. */
const SUNDAY = at('10T19:30');
const url = (id: number) => `https://moodle.example.ac.il/mod/zoom/view.php?id=${id}`;
const zoom = (...names: string[]) =>
  names.map((name, i) => ({ id: i + 1, name, module: 'zoom', url: url(i + 1) }));
const found = (names: string[], start = SUNDAY) => zoomLink(zoom(...names), start);

test('a Sunday in Israel, or a virtual room', () => {
  expect(byZoom(at('10T00:30'), '204')).toBe(true);
  expect(byZoom(at('12T10:00'), '204')).toBe(false);
  expect(byZoom(at('12T10:00'), 'כיתה וירטואלית')).toBe(true);
  expect(byZoom(at('12T10:00'), 'ורטואלי')).toBe(true);
});

test.each([
  ['the day and hours', ["קישור קבוע לשיעורים - יום א', 19:30-21:00"], 0],
  [
    'the day beats the other days and office hours',
    ['קורס לדוגמה יום ב שעה 1300', 'קורס לדוגמה ערב יום א 16', 'קישור לשעת קבלה - מתרגל'],
    1,
  ],
  ['one item with no day', ['קישור לשיעורים'], 0],
  ['the day beats no day', ['קישור לשיעורים', 'שיעור יום א׳'], 1],
  ['the hour decides', ['יום א 16', 'יום א 19:30-21:00'], 1],
  ['1900 and 10.00', ['יום א 10.00', 'יום א 1900'], 1],
  ['the end of a range is no start', ['יום א 16:00-19:00', 'יום א 19:00-21:00'], 1],
  ['a year is no hour', ['שיעורים 2027', 'שיעורים 19:30'], 1],
  ['recordings of lessons are lessons', ["כניסה לשיעורים והקלטות יום א'"], 0],
  ['a list of days', ["ימי ב' ו-א'", 'יום ב'], 0],
  ['"יום אחד" is no day', ['מפגש של יום אחד'], 0],
] as const)('the link: %s', (_, names, index) => {
  expect(found([...names])).toBe(url(index + 1));
});

test.each([
  ['two items with no day', ['קישור לשיעורים', 'מפגש']],
  ['only another day', ['יום ב']],
  ['only office hours and recordings', ['שעות קבלה', 'הקלטות']],
  ['recordings named after lessons', ['הקלטות התרגול של הערב', 'הקלטות שיעורים']],
  ['two of the same hour', ['יום א 19:00', 'יום א 19:30']],
  ['nothing', []],
])('no guess: %s', (_, names) => {
  expect(found(names)).toBeUndefined();
});

test('a locked item, or another module, does not count', () => {
  const [item] = zoom('שיעורים');
  const course = 'https://moodle.example.ac.il/course/view.php?id=1';
  expect(zoomLink([{ ...item!, url: course }], SUNDAY)).toBeUndefined();
  expect(zoomLink([{ ...item!, module: 'url' }], SUNDAY)).toBeUndefined();
});

test('a press joins the meeting; any other address stays as it is', () => {
  expect(joinUrl(url(5))).toBe('https://moodle.example.ac.il/mod/zoom/loadmeeting.php?id=5');
  const course = 'https://moodle.example.ac.il/course/view.php?id=5';
  expect(joinUrl(course)).toBe(course);
});
