import { expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import script from '../../entrypoints/yedion';
import { findButton, findStep, readTests } from '../../lib/yedion/yedion';
import {
  HEADERS,
  ROWS,
  SECRET_ID,
  SECRET_TOKEN,
  yedionPage,
  semestersPage,
} from '../fixtures/yedionPage';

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
  const wrapped = parse(yedionPage());
  const box = wrapped.createElement('div');
  box.append(...wrapped.querySelectorAll('.Table > .Tr:not(.Th)'));
  wrapped.querySelector('.Table')!.append(box);
  expect(readTests(wrapped)).toBe('unreadable');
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

const MENU = '<div style="display:none"><button>הצגת מחברות - בחינה</button></div>';
const RUN = '<button>ביצוע</button>';
const HOME = `<h2>דף הבית</h2>${MENU}`;
const FORM = `<h2>הצגת מחברות - בחינה</h2>${MENU}${RUN}`;
const CONTACT = `<h2>פניה למרצה</h2>${MENU}${RUN}`;

test.each([
  ['home', HOME, 'menu'],
  ['the tests page before "run"', FORM, 'run'],
  ['the table', yedionPage() + MENU + RUN, undefined],
  ['a changed table', `${FORM}<div class="Table"></div>`, undefined],
  ['two "run" buttons', FORM + RUN, undefined],
  ['the contact form, whose "run" sends', CONTACT, undefined],
  ['no button', '<h2>דף הבית</h2>', undefined],
])('the next step on %s', (_, html, step) => {
  expect(findStep(parse(html))?.step).toBe(step);
});

test('the page before "run" is not yet the tests page', () => {
  expect(readTests(parse(FORM))).toBeUndefined();
});

/** What the page script answers, and which buttons it then clicks. */
async function page(html: string) {
  fakeBrowser.reset();
  // The contact form asks the worker what to fill in.
  vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(null as never);
  const listen = vi.spyOn(browser.runtime.onMessage, 'addListener');
  document.body.innerHTML = html;
  const clicked: string[] = [];
  const click = (event: Event) => {
    event.preventDefault();
    const button = event.target as HTMLButtonElement;
    clicked.push(button.dataset.arguments?.split(',')[0] ?? button.textContent!);
  };
  document.body.onclick = click;
  await script.main();
  const listener = listen.mock.calls.at(-1)![0] as (m: object, s: object, r: unknown) => void;
  listen.mockRestore();
  const ask = (message: object | string, later?: (answer: unknown) => void) => {
    let answer: unknown;
    const request =
      typeof message === 'string'
        ? message
        : { key: 'x', ...(!('load' in message) && { press: 'notebook' }), ...message };
    listener(request as object, {}, (a: unknown) => {
      answer = a;
      later?.(a);
    });
    return answer;
  };
  return { ask, clicked };
}

test('the page script steps on only when told to, once, a second later', async () => {
  vi.useFakeTimers();
  for (const [html, step, name] of [
    [HOME, 'menu', 'הצגת מחברות - בחינה'],
    [FORM, 'run', 'ביצוע'],
  ] as const) {
    const { ask, clicked } = await page(html);
    expect(ask({})).toBe(false);
    expect(ask({ steps: [step === 'menu' ? 'run' : 'menu'] })).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(clicked).toEqual([]);
    expect(ask({ steps: ['menu', 'run'] })).toEqual({ did: step });
    expect(ask({ steps: ['menu', 'run'] })).toBe(false);
    await vi.advanceTimersByTimeAsync(999);
    expect(clicked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(clicked).toEqual([name]);
  }
  const contact = await page(CONTACT);
  expect(contact.ask({ steps: ['menu', 'run'] })).toBe(false);
  vi.useRealTimers();
});

test('the page script downloads in its own tab, and tells a test that is gone', async () => {
  vi.useFakeTimers();
  const { ask, clicked } = await page(yedionPage());
  const [first] = readTests(document) as { key: string }[];
  expect(ask({ key: 'gone', steps: ['menu', 'run'] })).toBe('missing');
  expect(ask('yedionPressed')).toBe(false);
  expect(ask({ key: first!.key })).toEqual({ focus: false });
  expect(ask('yedionPressed')).toBe(true);
  await vi.runAllTimersAsync();
  expect(clicked).toEqual(['notebook1']);
  expect(findButton(document, first!.key, 'notebook')!.dataset.target).toBe('');
  vi.useRealTimers();
});

const PLAN = 'תוכנית בחינות והגשות';
const EXAMS_MENU = `<div style="display:none"><button>${PLAN}</button></div>`;
const EXAMS_FORM = `<h2>${PLAN}</h2>${EXAMS_MENU}<a>x</a><button>${PLAN}</button><select></select>${RUN}`;

test.each([
  ['home', HOME + EXAMS_MENU, 'menu'],
  ['the plan before "run"', EXAMS_FORM, 'run'],
  ['the plan itself', examsPage('05/01/2027') + EXAMS_MENU, undefined],
  ['the contact form', CONTACT + EXAMS_MENU, undefined],
  ['the tests page', FORM + EXAMS_MENU, 'menu'],
])('the next step to the exams on %s', (_, html, step) => {
  expect(findStep(parse(html), 'exams')?.step).toBe(step);
});

test('the page script says "loaded" only once the exams are saved', async () => {
  const load = { load: 'exams', steps: ['menu', 'run'] };
  for (const [html, answer] of [
    [examsPage('05/01/2027'), 'loaded'],
    [examsPage('31/02/2027'), 'unreadable'],
  ] as const) {
    const { ask } = await page(html);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await browser.storage.local.clear();
    let finish!: () => void;
    const held = new Promise<void>((resolve) => (finish = resolve));
    const set = browser.storage.local.set.bind(browser.storage.local);
    const spy = vi.spyOn(browser.storage.local, 'set').mockImplementation(async (data) => {
      await held;
      await set(data);
    });
    let got: unknown;
    ask(load, (value) => (got = value));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(got).toBeUndefined();
    finish();
    await vi.waitFor(() => expect(got).toBe(answer));
    expect(await browser.storage.local.get('exams')).toHaveProperty('exams.items');
    spy.mockRestore();
  }
});

test('the page script never moves to the exams without steps', async () => {
  vi.useFakeTimers();
  const { ask, clicked } = await page(EXAMS_FORM);
  expect(ask({ load: 'exams' })).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(clicked).toEqual([]);
  expect(ask({ load: 'exams', steps: ['run'] })).toEqual({ did: 'run' });
  await vi.advanceTimersByTimeAsync(1000);
  expect(clicked).toEqual(['ביצוע']);
  vi.useRealTimers();
});

test('a changed exam remembers what it was, through an unreadable page and a second reading', async () => {
  fakeBrowser.reset();
  const stored = async () =>
    (await browser.storage.local.get('exams')).exams as { items: { was?: { start: number } }[] };
  const visit = async (html: string) => {
    document.body.innerHTML = html;
    await script.main();
    await new Promise((resolve) => setTimeout(resolve, 10));
    return (await stored()).items[0]!.was;
  };
  // The first reading has nothing to compare with.
  expect(await visit(examsPage('05/01/2027'))).toBeUndefined();
  expect(await visit(examsPage('31/02/2027'))).toBeUndefined();
  const was = await visit(examsPage('07/01/2027'));
  expect(was).toMatchObject({ start: Date.parse('2027-01-05T07:00:00Z') });
  expect(await visit(examsPage('07/01/2027'))).toEqual(was);
});

const LIST = 'רשימת מערכת שעות';
const LIST_MENU = `<div style="display:none"><button>${LIST}</button></div>`;
const year = (options = ['1', '2', '3', '0']) =>
  `<select id="R1C2">${options.map((o) => `<option value="${o}">${o}</option>`).join('')}</select>`;
const listForm = (select = year()) =>
  `<h2>${LIST}</h2>${LIST_MENU}<button>${LIST}</button>${select}${RUN}`;

test.each([
  ['home', HOME + LIST_MENU + LIST_MENU, 'menu'],
  ['the list before "run"', listForm(), 'run'],
  ['the list itself', semestersPage() + LIST_MENU + RUN, undefined],
  ['the contact form', CONTACT + LIST_MENU, undefined],
])('the next step to the timetable list on %s', (_, html, step) => {
  expect(findStep(parse(html), 'semesters')?.step).toBe(step);
});

test('the page script chooses the whole year before "run", or presses nothing', async () => {
  vi.useFakeTimers();
  const load = { load: 'semesters', steps: ['menu', 'run'] };
  const good = await page(listForm());
  const chosen: string[] = [];
  document.body.addEventListener('change', (e) =>
    chosen.push((e.target as HTMLSelectElement).value),
  );
  // A tab of the user's: nothing is touched.
  expect(good.ask({ load: 'semesters' })).toBe(false);
  expect(chosen).toEqual([]);
  expect(good.ask(load)).toEqual({ did: 'run' });
  expect(chosen).toEqual(['0']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(good.clicked).toEqual(['ביצוע']);

  for (const select of ['', year(['1', '2'])]) {
    const { ask, clicked } = await page(listForm(select));
    expect(ask(load)).toBe('unreadable');
    await vi.advanceTimersByTimeAsync(2000);
    expect(clicked).toEqual([]);
  }
  vi.useRealTimers();
});

test('the timetable list is saved only on the way of the button', async () => {
  const { ask } = await page(semestersPage());
  ask('yedionPing');
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(await browser.storage.local.get('semesters')).toEqual({});
  let got: unknown;
  ask({ load: 'semesters', steps: ['menu', 'run'] }, (value) => (got = value));
  await vi.waitFor(() => expect(got).toBe('loaded'));
  expect(await browser.storage.local.get('semesters')).toHaveProperty('semesters.items.length', 5);
});
