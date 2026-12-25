import { expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import script from '../../entrypoints/yedion';
import { buildTabs, testsView } from '../../lib/tabs';
import { readCourseGrades } from '../../lib/yedion/schedule';
import { findStep } from '../../lib/yedion/yedion';
import { GRADE_CARDS, gradesForm, gradesPage } from '../fixtures/yedionPage';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const card = GRADE_CARDS[0]!;
const read = (more: object = {}) => readCourseGrades(parse(gradesPage([{ ...card, ...more }])));

test('reads a row without its code, lecturer or button', () => {
  expect(read({ grade: '88.00', sitting: '2', appealBy: '01/03/2027' })).toStrictEqual([
    {
      semester: 'שנה תשפ"ז סמסטר א',
      course: 'מבוא לדוגמאות',
      kind: 'שעור',
      sitting: '2',
      grade: '88.00',
      appealBy: '01/03/2027',
    },
  ]);
  expect(read({ grade: '' })).toMatchObject([{ grade: '', appealBy: '' }]);
});

test('never a course that is silently missing', () => {
  expect(read({ title: '900001' })).toBe('unreadable');
  const without = gradesPage([card]).replace(/ציון: טרם/, 'טרם');
  expect(readCourseGrades(parse(without))).toBe('unreadable');
});

test('another page, or no cards yet, is nothing', () => {
  expect(readCourseGrades(parse(gradesForm()))).toBeUndefined();
  const other = gradesPage([card]).replace('רשימת ציונים', 'אחר');
  expect(readCourseGrades(parse(other))).toBeUndefined();
});

const MENU = '<div hidden><button>רשימת ציונים</button><button>רשימת ציונים</button></div>';

test.each([
  ['the home page', `<h2>דף הבית</h2>${MENU}`, 'menu'],
  ['the form', `${gradesForm()}${MENU}`, 'run'],
  ['the contact form', `<h2>פניה למרצה</h2>${gradesForm()}`, undefined],
])('the next step on %s', (_, html, step) => {
  expect(findStep(parse(html), 'courseGrades')?.step).toBe(step);
});

async function page(html: string) {
  fakeBrowser.reset();
  vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(null as never);
  const listen = vi.spyOn(browser.runtime.onMessage, 'addListener');
  document.body.innerHTML = html;
  const clicked = vi.fn();
  document.body.onclick = (e) => {
    e.preventDefault();
    clicked();
  };
  await script.main();
  const listener = listen.mock.calls.at(-1)![0] as (m: object, s: object, r: unknown) => void;
  listen.mockRestore();
  let answer: unknown;
  listener({ load: 'courseGrades', steps: ['menu', 'run'] }, {}, (a: unknown) => (answer = a));
  return { answer: () => answer, clicked };
}

const chosen = () =>
  ['R1C1', 'R1C2'].map((id) => document.querySelector<HTMLSelectElement>(`#${id}`)!.value);

test('asks for every year and the whole year, then presses once', async () => {
  vi.useFakeTimers();
  const changed: string[] = [];
  document.addEventListener('change', (e) => changed.push((e.target as Element).id));
  const { answer, clicked } = await page(gradesForm());
  expect(answer()).toEqual({ did: 'run' });
  expect(chosen()).toEqual(['-1', '0']);
  expect(changed).toEqual(['R1C1', 'R1C2']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(clicked).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

test.each([
  ['no "all years"', gradesForm('')],
  ['a missing field', gradesForm().replace('id="R1C2"', 'id="other"')],
])('%s: nothing is pressed', async (_, html) => {
  vi.useFakeTimers();
  const { answer, clicked } = await page(html);
  expect(answer()).toBe('unreadable');
  await vi.advanceTimersByTimeAsync(2000);
  expect(clicked).not.toHaveBeenCalled();
  vi.useRealTimers();
});

test('only words other than "not yet" are rows; what no course matches is apart', () => {
  const items = readCourseGrades(
    parse(
      gradesPage([
        card,
        { ...card, grade: '' },
        { ...card, grade: '88' },
        { ...card, grade: 'זכוי', title: '900009 קורס אחר' },
      ]),
    ),
  ) as never[];
  const tabs = buildTabs(
    {
      baseUrl: 'https://moodle.example.ac.il',
      courses: [
        { id: 1, name: 'מבוא לדוגמאות', fullName: '2027 א מבוא לדוגמאות', activities: [] },
      ] as never,
      courseGrades: { items, readAt: 1 },
      news: [],
      known: [],
    },
    Date.now(),
  ).tests;
  expect(tabs.blocks.map((b) => [b.course?.id, b.grades.map((g) => g.grade)])).toEqual([
    [1, ['88']],
  ]);
  expect(tabs.extra.map((g) => g.course)).toEqual(['קורס אחר']);
  expect(testsView(tabs.blocks, 'grades')).toHaveLength(1);
  expect(testsView(tabs.blocks, 'exams')).toEqual([]);
});
