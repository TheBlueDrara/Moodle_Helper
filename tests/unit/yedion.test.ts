import { expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import script from '../../entrypoints/yedion';
import { findButton, readTests } from '../../lib/yedion/yedion';
import { HEADERS, ROWS, SECRET_ID, SECRET_TOKEN, yedionPage } from '../fixtures/yedionPage';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

test('reads the tests, without the mobile labels and with real quotes', () => {
  expect(readTests(parse(yedionPage()))).toEqual([
    {
      key: "900001 מבוא לדוגמאות|מבחן אמצע 1|א'",
      course: '900001 מבוא לדוגמאות',
      lecturer: 'ד"ר פלונית',
      name: 'מבחן אמצע 1',
      sitting: "א'",
      appealBy: '01/02/2027',
      grade: '88',
      solution: true,
      notebook: true,
    },
    {
      key: "900002 ניתוח בדיות|מבחן סופי|ב'",
      course: '900002 ניתוח בדיות',
      lecturer: 'מר אלמוני',
      name: 'מבחן סופי',
      sitting: "ב'",
      appealBy: '',
      grade: 'טרם',
      solution: true,
      notebook: false,
    },
  ]);
});

test('finds columns by header, not position', () => {
  const reverse = <T>(list: T[]) => [...list].reverse();
  const page = yedionPage({ headers: reverse(HEADERS), rows: ROWS.map(reverse) });
  expect(readTests(parse(page))).toEqual(readTests(parse(yedionPage())));
});

test('reads a header row placed before the table', () => {
  const page = parse(yedionPage());
  const table = page.querySelector('.Table')!;
  table.before(table.querySelector('.Th')!);
  expect(readTests(page)).toEqual(readTests(parse(yedionPage())));
});

test('tells a changed tests page from another page', () => {
  const headers = HEADERS.map((h) => (h === 'הציון' ? 'אחר' : h));
  expect(readTests(parse(yedionPage({ headers })))).toBe('unreadable');
  expect(readTests(parse('<h2>הצגת מחברות - בחינה</h2>'))).toBe('unreadable');
  expect(readTests(parse(yedionPage({ heading: 'מערכת שעות' })))).toBeUndefined();
});

test('gives duplicate rows their own keys and buttons', () => {
  const page = parse(yedionPage({ rows: [ROWS[0]!, ROWS[0]!] }));
  const tests = readTests(page);
  if (!Array.isArray(tests)) throw new Error('not read');
  expect(new Set(tests.map((t) => t.key)).size).toBe(2);
  const found = tests.map((t) => findButton(page, t.key, 'notebook'));
  expect(found[0]).not.toBe(found[1]);
});

test('only ever finds the two file buttons, never the appeal one', () => {
  const page = parse(yedionPage());
  const [first, second] = readTests(page) as Exclude<
    ReturnType<typeof readTests>,
    string | undefined
  >;
  expect(findButton(page, first!.key, 'solution')!.dataset.arguments).toContain('solution1');
  expect(findButton(page, first!.key, 'notebook')!.dataset.arguments).toContain('notebook1');
  expect(findButton(page, second!.key, 'notebook')).toBeUndefined();
  expect(findButton(page, 'other', 'notebook')).toBeUndefined();

  // Even with the appeal button moved into a file column.
  const moved = ROWS[0]!.map((value, i) => (i === 7 ? ROWS[0]![8]! : value));
  expect(findButton(parse(yedionPage({ rows: [moved] })), first!.key, 'notebook')).toBeUndefined();
});

test('the page script saves nothing secret, and keeps old tests if the page changes', async () => {
  fakeBrowser.reset();
  const stored = async () => (await browser.storage.local.get('tests')).tests;
  const visit = async (html: string) => {
    document.body.innerHTML = html;
    await script.main();
  };
  await visit(yedionPage({ heading: 'מערכת שעות' }));
  expect(await stored()).toBeUndefined();

  await visit(yedionPage());
  await vi.waitFor(async () => expect(await stored()).toHaveProperty('tests.length', 2));
  const saved = JSON.stringify(await browser.storage.local.get());
  for (const secret of [SECRET_ID, SECRET_TOKEN, 'ישראלה']) expect(saved).not.toContain(secret);

  const before = await stored();
  await visit(yedionPage({ headers: HEADERS.slice(1) }));
  await vi.waitFor(async () =>
    expect(await stored()).toEqual({ ...(before as object), unreadable: true }),
  );
});

test('an empty file cell means no file', () => {
  const none = ROWS[0]!.map((value, i) => (i === 6 ? '' : value));
  expect(readTests(parse(yedionPage({ rows: [none] })))).toMatchObject([{ solution: false }]);
});

const lessonsPage = (when: string, header = 'תאריך ושעה') => {
  const row = (cells: string[]) =>
    `<div class="row">${cells.map((c) => `<div class="col">${c}</div>`).join('')}</div>`;
  const rows = [[header, 'כותרת', 'כיתה'], ...(when ? [[when, 'שיעור', '101']] : [])];
  return `<div class="TimeTable_tbl">${rows.map(row).join('')}</div>`;
};
const examsPage = (date: string) => {
  const headers = ['מועד', 'שם קורס', 'סוג מקצוע', 'תאריך', 'שעת התחלה', 'חדר בחינה'];
  const cols = (cells: string[]) => cells.map((c) => `<div class="col">${c}</div>`).join('');
  return `<h2>תוכנית בחינות והגשות</h2><div class="Table"><div class="Th">${cols(headers)}</div>
    <div class="Father Tr">${cols(['א', 'קורס', 'מבחן', date, '09:00', ''])}</div></div>`;
};

test.each([
  ['lessons', lessonsPage('25/12/2026 08:00 - 10:00'), lessonsPage('', 'אחר'), lessonsPage('')],
  ['exams', examsPage('05/01/2027'), examsPage('31/02/2027'), examsPage('')],
])('%s: a good, unreadable, unrelated and empty page', async (key, good, bad, empty) => {
  fakeBrowser.reset();
  const stored = async () => (await browser.storage.local.get(key))[key] as object | undefined;
  const visit = async (html: string) => {
    document.body.innerHTML = html;
    await script.main();
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  await visit('<p>דף אחר</p>');
  expect(await stored()).toBeUndefined();
  await visit(good);
  const read = (await stored())!;
  expect(read).toHaveProperty('items.length', 1);
  await visit(bad);
  expect(await stored()).toEqual({ ...read, unreadable: true });
  await visit('<p>דף אחר</p>');
  expect(await stored()).toEqual({ ...read, unreadable: true });
  await visit(empty);
  expect(await stored()).toHaveProperty('items', []);
  expect(await stored()).not.toHaveProperty('unreadable');
});
