import { beforeEach, expect, test } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  findCourse,
  knownCourses,
  onlyNamesCourse,
  shortCourseName,
  withShortNames,
} from '../../lib/courseName';

beforeEach(() => fakeBrowser.reset());

const KNOWN = ['כלים מתמטיים', "כלים מתמטיים בניהול א'", 'מבוא לניהול'];

test.each([
  ["2027 א כלים מתמטיים בניהול א' כהן דנה", "כלים מתמטיים בניהול א'"],
  ['2027 שנתי מבוא לניהול כהן דנה', 'מבוא לניהול'],
  // Unknown to מידע-נט: the lecturer can't be told apart, so it stays.
  ['2027 א משפט עסקי כהן דנה', 'משפט עסקי כהן דנה'],
  // A longer course that starts like a known one must not get the shorter name.
  ['2027 א מבוא לניהול פיננסי כהן דנה', 'מבוא לניהול פיננסי כהן דנה'],
  ['קורס 1', 'קורס 1'],
])('shortens %s', (full, short) => {
  expect(shortCourseName(full, KNOWN)).toBe(short);
});

test('keeps a longer course whole beside a shorter known one', () => {
  expect(shortCourseName('2027 א שיווק דיגיטלי כהן דנה', ['שיווק'])).toBe('שיווק דיגיטלי כהן דנה');
  expect(shortCourseName('2027 א שיווק כהן דנה', ['שיווק'])).toBe('שיווק');
});

test('shows the full name of both courses that would look the same', () => {
  const courses = ['2027 א שיווק כהן דנה', '2027 ב שיווק לוי רון', '2027 א מבוא לניהול כהן דנה'];
  const shown = withShortNames(
    courses.map((name) => ({ name })),
    ['שיווק', 'מבוא לניהול'],
  );
  expect(shown.map((c) => c.name)).toEqual([courses[0], courses[1], 'מבוא לניהול']);
  expect(shown.map((c) => c.fullName)).toEqual(courses);
});

test('takes the names from the saved tests and exams, without codes or repeats', async () => {
  expect(await knownCourses()).toEqual([]);
  await browser.storage.local.set({
    tests: { tests: [{ course: '110142 מבוא לניהול' }] },
    exams: { items: [{ course: 'מבוא לניהול' }, { course: 'משפט עסקי' }] },
  });
  expect(await knownCourses()).toEqual(['מבוא לניהול', 'משפט עסקי']);
});

const moodle = (name: string) => ({ name: `2027 א ${name}` });
const math = moodle("כלים מתמטיים בניהול א' כהן דנה");
const law = moodle('משפט עסקי לוי רון');
const intro = moodle('מבוא למנהל עסקים לוי רון');
const all = [math, law, intro];
const known = ["כלים מתמטיים בניהול א'", 'משפט עסקי', 'מבוא למנהל עסקים'];

test.each([
  ["110142 כלים מתמטיים בניהול א'", math],
  ["תר' כלים מתמטיים בניהול א' גב' כהן דנה", math],
  ['תר׳ משפט עסקי', law],
  ["משפט עסקי עו''ד לוי רון", law],
  ['מבוא למנהל עסקים מר לוי רון', intro],
  ['קורס שלא קיים', undefined],
  // Only the start of a word.
  ['משפט עס', undefined],
])('which course is %s', (title, course) => {
  expect(findCourse(title, all, known)).toBe(course);
});

test('no course when two fit, or a lesson has no known name to cut at', () => {
  expect(findCourse('משפט עסקי', [law, moodle('משפט עסקי כהן דנה')], known)).toBeUndefined();
  expect(findCourse("משפט עסקי עו''ד לוי רון", all, [])).toBeUndefined();
});

test.each([
  'קורס משפט, סימסטר א\' תשפ"ז, מרצה: דנה כהן',
  'קורס משפט, סמסטר ב׳ תשפ״ז, מרצה: דנה כהן',
  'משפט, סמסטר קיץ 2027',
  'קורס משפט, תשפ"ז, מרצה דנה בת אל כהן',
  'משפט',
])('a Zoom title that only names its course: %s', (title) => {
  expect(onlyNamesCourse(title, 'משפט')).toBe(true);
});

test.each([
  'קורס משפט, תגבור',
  'קורס משפט, סמסטר א\' תשפ"ז - תגבור',
  'קורס משפט - תשפ"ז',
  "קורס משפט, סמסטר א', 2",
  'קורס משפט, מרצה: אבי בן דוד כהן לוי',
  'קורס משפט, מרצה: קבוצה 2',
  'קורס אחר, סמסטר א\' תשפ"ז',
  'קורס משפט עסקי, סמסטר א\' תשפ"ז',
  '',
])('the whole Zoom title stays: %s', (title) => {
  expect(onlyNamesCourse(title, 'משפט')).toBe(false);
});
