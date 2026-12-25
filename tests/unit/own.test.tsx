/** The student's own tasks (docs/OWN-TASKS.md). */
import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App as Dashboard } from '../../entrypoints/dashboard/App';
import { App as Popup } from '../../entrypoints/popup/App';
import { openReminder, updateAlerts } from '../../lib/alerts';
import { calendarEvents, icsText } from '../../lib/calendar';
import { israelDay } from '../../lib/israelTime';
import type { Item } from '../../lib/moodle/items';
import {
  changeOwn,
  cleanTitle,
  dateValue,
  dueAt,
  ownItems,
  readOwn,
  type OwnTask,
} from '../../lib/ownTasks';
import { buildTabs, type Input } from '../../lib/tabs';
import he from '../../public/_locales/he/messages.json';
import { stubLocks } from '../fixtures/locks';

const BASE = 'https://moodle.example.ac.il';
const DAY = 86_400_000;
const COURSE = { id: 1, name: 'אלגברה' };
const word = (key: keyof typeof he) => he[key].message;

const after = (days: number) => dueAt(dateValue(Date.now() + days * DAY))!;
const own = (id: number, days = 1, more: Partial<OwnTask> = {}): OwnTask => ({
  id,
  title: `משימה ${id}`,
  course: COURSE,
  at: after(days),
  dated: Date.now() - 30 * DAY,
  ...more,
});
const item = (id: number, days = 1, more: Partial<Item> = {}): Item => ({
  id,
  kind: 'homework',
  title: `מטלה ${id}`,
  course: COURSE,
  at: after(days),
  durationMs: 0,
  actionable: true,
  url: `${BASE}/mod/assign/view.php?id=${id}`,
  ...more,
});

const store = (tasks: OwnTask[], items?: Item[], fetchedAt = Date.now()) =>
  browser.storage.local.set({
    baseUrl: BASE,
    // The fake storage hands out its own arrays: an empty one would be changed by a failed save.
    ownTasks: tasks.length ? { [BASE]: tasks } : {},
    ...(items && { cache: { baseUrl: BASE, items, courses: [COURSE], fetchedAt } }),
  });

const notify = vi.fn();
const badge = vi.fn();
const color = vi.fn();
const openTab = vi.fn();
const contains = vi.fn();
const sendMessage = vi.fn();
const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });

let root: HTMLElement;
beforeEach(() => {
  fakeBrowser.reset();
  stubLocks();
  for (const mock of [notify, badge, color, openTab]) mock.mockReset().mockResolvedValue(undefined);
  contains.mockReset().mockResolvedValue(true);
  sendMessage.mockReset().mockResolvedValue({ ok: false, error: 'NETWORK' });
  Object.assign(browser.notifications, {
    create: notify,
    clear: vi.fn().mockResolvedValue(true),
    getAll: vi.fn().mockResolvedValue({}),
  });
  Object.assign(browser.action, { setBadgeText: badge, setBadgeBackgroundColor: color });
  Object.assign(browser.tabs, { create: openTab });
  Object.assign(browser.permissions, { contains, onAdded: event(), onRemoved: event() });
  Object.assign(browser.runtime, {
    sendMessage,
    getURL: (path: string) => `chrome-extension://id${path}`,
  });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  if (root) render(null, root);
  location.hash = '';
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

test('a title is one plain line of at most 200 characters', () => {
  expect(cleanTitle('  \u202Eשלום\n\tעולם\u0007  ')).toBe('שלום עולם');
  expect(cleanTitle('א'.repeat(250))).toHaveLength(200);
  expect(cleanTitle(' \u200F \n ')).toBe('');
});

test('a task is due at 23:59 in Israel, in summer and in winter', () => {
  expect(dueAt('2027-07-05')).toBe(Date.parse('2027-07-05T23:59:00+03:00'));
  expect(dueAt('2027-01-05')).toBe(Date.parse('2027-01-05T23:59:00+02:00'));
  expect(dueAt('2027-02-30')).toBeUndefined();
  expect(dateValue(dueAt('2027-07-05')!)).toBe('2027-07-05');
});

test('two changes at once both stay, and another address keeps its own', async () => {
  await browser.storage.local.set({ ownTasks: { other: [own(9)] } });
  await Promise.all([
    changeOwn(BASE, 1, () => own(1)),
    changeOwn(BASE, 2, () => own(2)),
    changeOwn(BASE, 3, (old) => old),
  ]);
  expect((await readOwn(BASE)).map((t) => t.id)).toEqual([1, 2]);
  expect((await readOwn('other')).map((t) => t.id)).toEqual([9]);
  await changeOwn(BASE, 1, () => undefined);
  expect((await readOwn(BASE)).map((t) => t.id)).toEqual([2]);
  expect(ownItems([own(1), own(2, 1, { done: 5 })])).toMatchObject([
    { id: 1, own: true, url: 'chrome-extension://id/dashboard.html#tasks/1' },
  ]);
});

test('the number counts own tasks, red when one is late, also without homework', async () => {
  await store([own(1), own(2, 30), own(3, 1, { done: 1 })]);
  await updateAlerts();
  expect(badge).toHaveBeenLastCalledWith({ text: '1' });
  const blue = color.mock.lastCall![0].color;
  await store([own(1), own(2, -1)]);
  await updateAlerts();
  expect(badge).toHaveBeenLastCalledWith({ text: '2' });
  expect(color.mock.lastCall![0].color).not.toBe(blue);
  contains.mockResolvedValue(false);
  await updateAlerts();
  expect(badge).toHaveBeenLastCalledWith({ text: '' });
});

test('one reminder: again for a new date, not for a new title, and homework keeps its key', async () => {
  const task = own(1, 2);
  await store([task], [item(5, 1)]);
  await Promise.all([updateAlerts(), updateAlerts()]);
  expect(notify.mock.calls.map((call) => call[0])).toEqual([`5:${after(1)}`, `own:${task.at}:1`]);
  expect(notify.mock.calls[1]![1].title.startsWith(word('ownPrefix'))).toBe(true);
  expect(notify.mock.calls[1]![1].message.split('\n')).toEqual([
    '\u2068משימה 1\u2069',
    '\u2068אלגברה\u2069',
    word('ownNotMoodle'),
  ]);
  await store([{ ...task, title: 'אחר' }], [item(5, 1)]);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
  await store([{ ...task, at: after(1) }], [item(5, 1)]);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(3);
});

test('no reminder for a date that was already close when chosen, or for a done one', async () => {
  await store([own(1, 2, { dated: Date.now() }), own(2, 2, { done: 1 })]);
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
  // With fewer days it is no longer "already close".
  await browser.storage.local.set({ reminderDays: 1 });
  await store([own(1, 0, { dated: Date.now() - DAY })]);
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
});

test('a press on the reminder opens the course, or the tab when the task is gone', async () => {
  await store([own(7)]);
  await openReminder(`own:${after(1)}:7`);
  await openReminder(`own:${after(1)}:8`);
  expect(openTab.mock.calls.map((call) => call[0].url)).toEqual([
    'chrome-extension://id/dashboard.html#tasks/1',
    'chrome-extension://id/dashboard.html#tasks',
  ]);
});

const tabs = (input: Partial<Input>) =>
  buildTabs({ baseUrl: BASE, news: [], known: [], ...input }, Date.now());
const courses: Input['courses'] = [
  { ...COURSE, activities: [], posts: [] },
  { id: 2, name: 'לוגיקה', activities: [], posts: [] },
];
const ids = (list: { own?: OwnTask; title: string }[]) => list.map((t) => t.own?.id ?? t.title);

test('where an own task goes, and which one the top card names', () => {
  const list = [own(1, -1), own(2, 3), own(3, 1, { done: 5 }), own(4, 1, { done: 5 })];
  const { tasks, line } = tabs({ courses, items: [item(8, 3)], own: list, keepOwn: new Set([4]) });
  const block = tasks.blocks[0]!;
  expect(ids(block.late)).toEqual([1]);
  // Kept where it was; on one day Moodle's comes first.
  expect(ids(block.open)).toEqual([4, 'מטלה 8', 2]);
  expect(ids(block.ownDone)).toEqual([3]);
  expect(block.late[0]!.accepted).toBeUndefined();
  expect(line.task!.entry.title).toBe('מטלה 8');
  const kept = tabs({ courses, own: [own(1, -1, { done: 5 })], keepOwn: new Set([1]) });
  expect([kept.line.late, kept.line.lateIn]).toEqual([0, undefined]);
});

test('a course that is gone from the list: the task stays', () => {
  const gone = own(1, 1, { course: { id: 9, name: 'ישן' } });
  expect(tabs({ courses, own: [gone] }).tasks.blocks[0]).toMatchObject({ name: 'ישן', gone: true });
  // Not known without the list.
  expect(tabs({ own: [gone] }).tasks.blocks[0]!.gone).toBeUndefined();
});

test('the same homework in Moodle: by day or by title, never merged', () => {
  const twin = (task: Partial<OwnTask>, items = [item(8, 3)]) =>
    tabs({ courses, items, own: [own(1, 3, task)] })
      .tasks.blocks.flatMap((b) => [...b.late, ...b.open, ...b.ownDone])
      .find((t) => t.own)!.twin;
  expect(twin({})).toBe('מטלה 8');
  expect(twin({ at: after(9), title: 'מטלה "8"!' })).toBe('מטלה 8');
  expect(twin({ at: after(9) })).toBeUndefined();
  expect(twin({ course: { id: 2, name: 'לוגיקה' } })).toBeUndefined();
  expect(twin({ done: 1 })).toBeUndefined();
  const submitted = tabs({
    courses: [
      {
        ...COURSE,
        posts: [],
        activities: [
          { id: 5, kind: 'assign', title: 'הוגשה', url: '', due: after(3), finished: true },
        ],
      },
    ],
    own: [own(1, 3)],
  }).tasks.blocks[0]!;
  expect(submitted.open[0]!.twin).toBe('הוגשה');
});

test('the calendar file: all day, the same ID after a new date, nothing about Moodle', () => {
  const events = (tasks: OwnTask[], items?: Item[]) =>
    calendarEvents({ items, own: tasks, upcoming: [], now: Date.now() }, (key) =>
      word(key as keyof typeof he),
    );
  const first = events([own(1, 1), own(2, -1), own(3, 1, { done: 1 })]);
  expect(first).toMatchObject({ fromMoodle: 0, overdue: true });
  expect(first.tasks).toHaveLength(1);
  expect(first.tasks[0]).toMatchObject({ uid: 'own-1@moodle-helper', allDay: true });
  expect(events([own(1, 9)]).tasks[0]!.uid).toBe('own-1@moodle-helper');
  const file = icsText(first.tasks, Date.now()).replace(/\r\n /g, '');
  expect(file).toContain(`SUMMARY:${word('ownPrefix')} משימה 1 · אלגברה`);
  expect(file).toContain(`DESCRIPTION:${word('calOwnAbout')}`);
  expect(file).not.toContain('http');
  expect(file).not.toContain(word('calFromMoodle'));
  expect(israelDay(first.tasks[0]!.at)).toBe(israelDay(after(1)));
});

const q = <E extends Element = HTMLElement>(selector: string) =>
  root.querySelector<E & HTMLElement>(selector)!;
const panel = () => q('#panel-tasks');
const found = (selector: string) =>
  vi.waitFor(() => {
    const element = q(selector);
    expect(element).not.toBeNull();
    return element;
  });
const type = (name: string, value: string) => {
  const field = q<HTMLInputElement>(`.own-form [name="${name}"]`);
  field.value = value;
  field.dispatchEvent(new Event(name === 'course' ? 'change' : 'input', { bubbles: true }));
};
const tick = () => new Promise((done) => setTimeout(done, 20));
const submit = async () => {
  await tick();
  q('.own-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
};
const focused = (selector: string) =>
  vi.waitFor(() => expect(document.activeElement).toBe(q(selector)));

async function dashboard(tasks: OwnTask[], items: Item[] = [], refresh = true, age = 0) {
  await store(tasks, items, Date.now() - age);
  const tracker = { baseUrl: BASE, fetchedAt: Date.now(), courses };
  const cache = { baseUrl: BASE, items, courses: [COURSE], fetchedAt: Date.now() - age };
  sendMessage.mockImplementation(async (message) => {
    if (message === 'tracker') return { ok: true, tracker };
    return refresh ? { ok: true, cache } : { ok: false, error: 'NETWORK' };
  });
  render(<Dashboard />, root);
  await found('#panel-tasks .own-add');
}

test('the form: its errors, a failed save keeps the text, and the focus follows', async () => {
  await dashboard([]);
  q('.own-add').click();
  await focused('.own-form [name="title"]');
  await submit();
  await vi.waitFor(() => expect(panel().textContent).toContain(word('ownNoTitle')));
  expect(panel().textContent).toContain(word('ownNoCourse'));
  expect(panel().textContent).toContain(word('ownNoDate'));
  await focused('.own-form [name="title"]');
  type('title', 'לקרוא פרק 3');
  type('course', '2');
  type('date', dateValue(Date.now() - 2 * DAY));
  await submit();
  await vi.waitFor(() => expect(panel().textContent).toContain(word('ownPastDate')));
  type('date', dateValue(Date.now() + 2 * DAY));
  vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
  await submit();
  await vi.waitFor(() => expect(panel().textContent).toContain(word('saveFailed')));
  expect(q<HTMLInputElement>('.own-form [name="title"]').value).toBe('לקרוא פרק 3');
  expect(await readOwn(BASE)).toEqual([]);
  await submit();
  await vi.waitFor(async () => expect(await readOwn(BASE)).toHaveLength(1));
  const [saved] = await readOwn(BASE);
  expect(saved).toMatchObject({ title: 'לקרוא פרק 3', course: { id: 2, name: 'לוגיקה' } });
  expect(saved!.at).toBe(after(2));
  await focused(`[data-at="edit-${saved!.id}"]`);
  expect(q('[data-course="2"] details').hasAttribute('open')).toBe(true);
  expect(panel().textContent).not.toContain('הוגש');
  expect(panel().querySelector('.row')!.textContent).not.toContain('להגיש');

  // Cancel returns to the button that opened the form.
  q(`[data-at="edit-${saved!.id}"]`).click();
  await found('.own-form');
  await tick();
  q<HTMLButtonElement>('.own-form .ask-acts button:not([type="submit"])').click();
  await focused(`[data-at="edit-${saved!.id}"]`);

  // Delete asks first.
  q(`[data-at="edit-${saved!.id}"]`).click();
  await found('.own-form .danger');
  await tick();
  q('.own-form .danger').click();
  await focused('.own-form [data-at="keep"]');
  expect(await readOwn(BASE)).toHaveLength(1);
  q('.own-form .danger').click();
  await vi.waitFor(async () => expect(await readOwn(BASE)).toEqual([]));
  await focused('.own-add');
});

test('a ticked task stays in its place, and an unticked one keeps the focus', async () => {
  await dashboard([own(1, 1), own(2, -1)]);
  const box = await found('[data-at="box-2"]');
  box.click();
  await vi.waitFor(async () => expect((await readOwn(BASE))[1]!.done).toBeDefined());
  await found('.own-done [data-at="box-2"]');
  const rows = [...panel().querySelectorAll('[data-course="1"] ul .row input')];
  expect(rows.map((r) => r.getAttribute('data-at'))).toEqual(['box-2', 'box-1']);
  expect(panel().textContent).not.toContain(word('noOpenHomework'));
  // Leaving the tab moves it to the done ones.
  location.hash = 'posts';
  await found('#panel-tasks .part [data-at="box-2"]');
  location.hash = 'tasks';
  await focused('#panel-tasks');
  q('[data-at="box-2"]').click();
  await focused('[data-at="box-2"][data-done="false"]');
});

test('a failed tick puts the box back and says so', async () => {
  await dashboard([own(1, 1)]);
  const box = await found('[data-at="box-1"]');
  vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
  box.click();
  await vi.waitFor(() => expect(panel().textContent).toContain(word('saveFailed')));
  expect(q<HTMLInputElement>('[data-at="box-1"]').checked).toBe(false);
});

test('the form keeps its text when its task is deleted elsewhere, and saving brings it back', async () => {
  await dashboard([own(1, 1)]);
  (await found('[data-at="edit-1"]')).click();
  await found('.own-form');
  type('title', 'שונה');
  await changeOwn(BASE, 1, () => undefined);
  await vi.waitFor(() => expect(panel().querySelector('.row')).toBeNull());
  expect(q<HTMLInputElement>('.own-form [name="title"]').value).toBe('שונה');
  await submit();
  await vi.waitFor(async () =>
    expect(await readOwn(BASE)).toMatchObject([{ id: 1, title: 'שונה' }]),
  );
});

test('an own task does not silence a warning about Moodle’s list', async () => {
  await dashboard([own(1, 1)], [], false, 3 * DAY);
  await vi.waitFor(() => expect(panel().textContent).toContain(word('tasksUnknown')));
  // The top card names the own task, and says that Moodle's list is old.
  expect(q('.tile.task').textContent).toContain(word('lineNextOwn'));
  expect(q('.tile.task .pill.warn').textContent).toBe(word('lineStale'));
  expect(q('.tile.task a').getAttribute('href')).toBe('#tasks/1');
});

test('the popup lists own tasks without homework, late ones apart, and filters them', async () => {
  await store([
    own(1, -1),
    ...[2, 3, 4, 5, 6, 7, 8].map((id) => own(id, id)),
    own(9, 1, { course: { id: 2, name: 'לוגיקה' } }),
  ]);
  render(<Popup />, root);
  await vi.waitFor(() => expect(root.textContent).toContain(word('group_ownLate')));
  const row = q('.ownLate .item');
  expect(row.textContent).toContain(word('ownMark'));
  expect(row.textContent).not.toMatch(/\d\d:\d\d|הוגש|להגיש/);
  expect(row.getAttribute('href')).toBe('chrome-extension://id/dashboard.html#tasks/1');
  expect(root.textContent).not.toContain(word('group_overdue'));
  const select = q<HTMLSelectElement>('.filter select');
  select.value = '2';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(root.querySelectorAll('a.item')).toHaveLength(1));
});

test('an urgent own task that is read after the courses still takes the first card', async () => {
  const get = browser.storage.local.get.bind(browser.storage.local);
  vi.spyOn(browser.storage.local, 'get').mockImplementation((async (keys: string) => {
    if (keys === 'ownTasks') await new Promise((done) => setTimeout(done, 100));
    return get(keys);
  }) as unknown as typeof get);
  await dashboard([own(1, -1, { course: { id: 2, name: 'לוגיקה' } })], [item(8, 3)]);
  await found('[data-at="box-1"]');
  const cards = [...panel().querySelectorAll('.course-card')];
  expect(cards.map((card) => card.getAttribute('data-course'))).toEqual(['2', '1']);
});

test('the top card says when all the late work is the student’s own', async () => {
  const late = (input: Partial<Input>) => {
    const { line } = tabs({ courses, ...input });
    return [line.late, line.lateOwn];
  };
  expect(late({ own: [own(1, -1), own(2, -1, { done: 1 })] })).toEqual([1, 1]);
  expect(late({ own: [own(1, -1)], items: [item(8, -1)] })).toEqual([2, 1]);
  await dashboard([own(1, -1), own(2, -2)]);
  await vi.waitFor(() =>
    expect(q('.tile.task .late').textContent).toBe(`! 2 ${word('ownLateMany')}`),
  );
});

test('a date in another year has its year, in the popup too', async () => {
  const at = dueAt(`${Number(dateValue(Date.now()).slice(0, 4)) + 1}-06-15`)!;
  await store([own(1, 1, { at })]);
  render(<Popup />, root);
  await vi.waitFor(() => expect(q('a.item').textContent).toContain(dateValue(at).slice(0, 4)));
});

test('Escape closes only a form that was not changed, and a changed field loses its error', async () => {
  await dashboard([]);
  const escape = () =>
    q('.own-form').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  q('.own-add').click();
  await found('.own-form');
  await submit();
  await vi.waitFor(() => expect(panel().textContent).toContain(word('ownNoTitle')));
  type('title', 'א');
  await vi.waitFor(() => expect(panel().textContent).not.toContain(word('ownNoTitle')));
  expect(panel().textContent).toContain(word('ownNoCourse'));
  await tick();
  escape();
  await tick();
  expect(q('.own-form')).not.toBeNull();
  type('title', '');
  await tick();
  escape();
  await vi.waitFor(() => expect(q('.own-form')).toBeNull());
});

test('a double click saves once and deletes only after its own question', async () => {
  await dashboard([]);
  const press = async (selector: string, detail: number) => {
    await tick();
    q(selector).dispatchEvent(new MouseEvent('click', { detail, bubbles: true, cancelable: true }));
  };
  q('.own-add').click();
  await found('.own-form');
  type('title', 'א');
  type('course', '1');
  type('date', dateValue(Date.now() + DAY));
  await press('.own-form [type="submit"]', 2);
  await tick();
  expect(await readOwn(BASE)).toEqual([]);
  // Twice before the first is saved, as two presses of Enter.
  await submit();
  q('.own-form')?.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  await vi.waitFor(async () => expect(await readOwn(BASE)).toHaveLength(1));
  await tick();
  expect(await readOwn(BASE)).toHaveLength(1);
  const [saved] = await readOwn(BASE);
  (await found(`[data-at="edit-${saved!.id}"]`)).click();
  await found('.own-form .danger');
  await press('.own-form .danger', 2);
  await tick();
  expect(panel().textContent).not.toContain(word('ownAsk'));
  await press('.own-form .danger', 1);
  await press('.own-form .danger', 2);
  await tick();
  expect(await readOwn(BASE)).toHaveLength(1);
  await press('.own-form .danger', 1);
  await vi.waitFor(async () => expect(await readOwn(BASE)).toEqual([]));
});

test('a task saved outside the chosen dates is said so', async () => {
  await dashboard([own(1, 1)]);
  const range = (await found('#panel-tasks .dates select')) as HTMLSelectElement;
  range.value = '7';
  range.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  q('.own-add').click();
  await found('.own-form');
  type('title', 'א');
  type('course', '1');
  type('date', dateValue(Date.now() + 20 * DAY));
  await submit();
  await vi.waitFor(() => expect(q('.own-outside').textContent).toBe(word('ownOutside')));
  await focused('.own-add');
});
