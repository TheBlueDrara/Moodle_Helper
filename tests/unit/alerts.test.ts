import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from '../../entrypoints/background';
import { badgeFor, openReminder, updateAlerts } from '../../lib/alerts';
import type { Item } from '../../lib/moodle/items';
import { checkMinutes } from '../../lib/settings';
import he from '../../public/_locales/he/messages.json';

const BASE = 'https://moodle.example.ac.il';
const NOW = Date.parse('2027-01-19T10:00:00Z');
const HOUR = 3_600_000;
const item = (id: number, hours: number, extra: Partial<Item> = {}): Item => ({
  id,
  kind: 'homework',
  title: `Task ${id}`,
  course: { id: 1, name: 'Course' },
  at: NOW + hours * HOUR,
  durationMs: 0,
  actionable: true,
  url: `${BASE}/mod/assign/view.php?id=${id}`,
  ...extra,
});
const save = (...items: Item[]) =>
  browser.storage.local.set({ baseUrl: BASE, cache: { baseUrl: BASE, items, fetchedAt: NOW } });

const notify = vi.fn();
const badge = vi.fn();
const openTab = vi.fn();
const fetchMock = vi.fn<typeof fetch>();
const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  for (const mock of [notify, badge, openTab, fetchMock]) mock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.notifications, {
    create: notify,
    clear: vi.fn().mockResolvedValue(true),
    onClicked: event(),
  });
  Object.assign(browser.action, {
    setBadgeText: badge,
    setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
  });
  Object.assign(browser.tabs, { create: openTab });
  Object.assign(browser.permissions, {
    contains: vi.fn().mockResolvedValue(true),
    onAdded: event(),
    onRemoved: event(),
  });
  Object.assign(browser.runtime, { getURL: (path: string) => `chrome-extension://id${path}` });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
});
afterEach(() => vi.useRealTimers());

test('badge counts open work due within 48 hours, red only when overdue', () => {
  const closed = item(1, -100, { actionable: false });
  const meeting = item(2, 5, { kind: 'meeting' });
  expect(badgeFor([closed, meeting, item(3, 49)], NOW).text).toBe('');
  const soon = badgeFor([item(3, 2), item(4, 48)], NOW);
  const overdue = badgeFor([item(3, 2), item(5, -1)], NOW);
  expect([soon.text, overdue.text]).toEqual(['2', '2']);
  expect(overdue.color).not.toBe(soon.color);
});

test('reminds once, 3 days before, for homework only', async () => {
  await save(item(1, 71), item(2, 73), item(3, 5, { kind: 'meeting' }), item(4, -5));
  await updateAlerts();
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0]![1]).toMatchObject({
    title: 'מועד הגשה בעוד 3 ימים · יום ו׳, 22 בינו׳',
    message: 'Task 1\nCourse\nשעה: 11:00',
  });
  vi.setSystemTime(NOW + 2 * HOUR);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
});

test('a postponed deadline gets a new reminder', async () => {
  await save(item(1, 10));
  await updateAlerts();
  await save(item(1, 60));
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
});

test('a failed notification is tried again', async () => {
  await save(item(1, 10));
  notify.mockRejectedValueOnce(new Error('blocked'));
  await expect(updateAlerts()).rejects.toThrow('blocked');
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
});

test('turning reminders off keeps the badge', async () => {
  await save(item(1, 10));
  await browser.storage.local.set({ reminders: false });
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
  expect(badge).toHaveBeenLastCalledWith({ text: '1' });
});

test('losing site access clears the badge', async () => {
  await save(item(1, 10));
  vi.mocked(browser.permissions.contains).mockResolvedValue(false as never);
  await updateAlerts();
  expect(badge).toHaveBeenLastCalledWith({ text: '' });
  expect(notify).not.toHaveBeenCalled();
});

test('clicking a reminder opens the assignment', async () => {
  await save(item(1, 10));
  await openReminder(`1:${NOW}`);
  expect(openTab).toHaveBeenCalledWith({ url: `${BASE}/mod/assign/view.php?id=1` });
});

test('background keeps one 30-minute alarm, and alerts even when Moodle is unreachable', async () => {
  await save(item(1, 10));
  fetchMock.mockRejectedValue(new TypeError('offline'));
  background.main();
  await vi.waitFor(async () =>
    expect(await browser.alarms.getAll()).toMatchObject([{ name: 'refresh', periodInMinutes: 30 }]),
  );
  const alarm = { name: 'refresh', scheduledTime: NOW, persistAcrossSessions: true };
  await fakeBrowser.alarms.onAlarm.trigger(alarm);
  await fakeBrowser.alarms.onAlarm.trigger(alarm);
  await vi.waitFor(() => expect(badge).toHaveBeenCalledWith({ text: '1' }));
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(notify).toHaveBeenCalledOnce();
});

test('an address saved during a running update is not missed', async () => {
  let finishFirst!: (value: boolean) => void;
  vi.mocked(browser.permissions.contains).mockReturnValueOnce(
    new Promise<boolean>((resolve) => (finishFirst = resolve)) as never,
  );
  fetchMock.mockRejectedValue(new TypeError('offline'));
  await browser.storage.local.set({ baseUrl: 'https://old.example.com' });
  background.main();
  const alarm = { name: 'refresh', scheduledTime: NOW, persistAcrossSessions: true };
  await fakeBrowser.alarms.onAlarm.trigger(alarm);
  await vi.waitFor(() => expect(browser.permissions.contains).toHaveBeenCalled());
  await browser.storage.local.set({ baseUrl: BASE });
  finishFirst(true);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${BASE}/my/`, expect.anything()));
});

const exam = (hours: number, extra: object = {}) => ({
  start: NOW + hours * HOUR,
  timed: true,
  course: 'Sample',
  type: 'Final',
  sitting: 'A',
  room: '305',
  ...extra,
});
const saveExams = (items: object[], extra: object = {}) =>
  browser.storage.local.set({
    exams: { items, readAt: Date.parse('2027-01-02T10:00:00Z'), ...extra },
  });
const sentMessage = (call = 0) =>
  (notify.mock.calls[call]![1] as { message: string }).message.replace(/[\u2068\u2069]/g, '');

test('one exam reminder, 3 days before, without any Moodle address', async () => {
  await saveExams([exam(71), exam(73, { course: 'Far' }), exam(-1, { course: 'Past' })]);
  await updateAlerts();
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0]![0]).toBe(`exam:${NOW + 71 * HOUR}:Sample|Final|A`);
  // 2027-01-22T09:00Z, in Israel.
  expect(notify.mock.calls[0]![1]).toMatchObject({ title: 'מבחן בעוד 3 ימים · יום ו׳, 22 בינו׳' });
  expect(sentMessage()).toBe(
    'Sample · Final · מועד A\n' +
      'לפי מידע-נט מ: 2 בינו׳ 2027. ייתכן שהמועד או החדר השתנו.\n' +
      'שעה: 11:00 · מיקום: 305',
  );
  expect(badge).toHaveBeenLastCalledWith({ text: '' });
});

test('an exam without a time or room, from a page that could not be read later', async () => {
  // Midnight in Israel, 3 days ahead: counts from 09:00.
  const start = Date.parse('2027-01-21T22:00:00Z');
  await saveExams([exam(0, { start, timed: false, room: 'טרם נקבע' })], { unreadable: true });
  vi.setSystemTime(start + 9 * HOUR - 72 * HOUR - 1);
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
  vi.setSystemTime(start + 9 * HOUR - 72 * HOUR);
  await updateAlerts();
  expect(sentMessage()).toContain('מ: 2 בינו׳ 2027');
  expect(sentMessage()).toContain('עוד אין שעה · החדר עוד לא נקבע.');
  await saveExams([exam(0, { start, timed: false, room: '', course: 'Today' })]);
  vi.setSystemTime(start + HOUR);
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
});

test('a moved exam reminds again; the setting turns it off', async () => {
  await saveExams([exam(10)]);
  await updateAlerts();
  await saveExams([exam(20)]);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
  await browser.storage.local.set({ reminders: false });
  await saveExams([exam(30)]);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(2);
});

test('exams need מידע-נט access only', async () => {
  await save(item(1, 10));
  await saveExams([exam(10)]);
  vi.mocked(browser.permissions.contains).mockImplementation((async ({
    origins,
  }: {
    origins: string[];
  }) => origins[0]!.includes('wwwi')) as never);
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0]![0]).toMatch(/^exam:/);

  notify.mockClear();
  await browser.storage.local.remove('reminded');
  vi.mocked(browser.permissions.contains).mockImplementation(
    (async ({ origins }: { origins: string[] }) => !origins[0]!.includes('wwwi')) as never,
  );
  await updateAlerts();
  expect(notify.mock.calls.map((c) => c[0])).toEqual([`1:${NOW + 10 * HOUR}`]);
});

test('a failure in one kind does not stop the other or the badge', async () => {
  await save(item(1, 10));
  await browser.storage.local.set({ exams: { items: 'broken' } });
  await expect(updateAlerts()).rejects.toThrow();
  expect(badge).toHaveBeenLastCalledWith({ text: '1' });
  expect(notify).toHaveBeenCalledOnce();

  notify.mockReset().mockRejectedValueOnce(new Error('blocked'));
  await browser.storage.local.remove('reminded');
  await saveExams([exam(10)]);
  await expect(updateAlerts()).rejects.toThrow('blocked');
  expect(notify).toHaveBeenCalledTimes(2);
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(3);
});

test('clicking an exam reminder opens the dashboard, even without a Moodle address', async () => {
  await openReminder(`exam:${NOW}:Sample|Final|A`);
  expect(openTab).toHaveBeenCalledWith({ url: 'chrome-extension://id/dashboard.html#tests/exams' });
});

const DAY_HOURS = 24;
const choose = (days: unknown) => browser.storage.local.set({ reminderDays: days });
const sentKeys = () => notify.mock.calls.map((c) => String(c[0]).split(':')[0]);

test.each([1, 7])('with %i days, only what is inside the range is announced', async (days) => {
  await choose(days);
  await save(item(1, days * DAY_HOURS), item(2, days * DAY_HOURS + 1));
  await saveExams([exam(days * DAY_HOURS), exam(days * DAY_HOURS + 1, { course: 'Far' })]);
  await updateAlerts();
  expect(notify.mock.calls.map((c) => c[0])).toEqual([
    `1:${NOW + days * 24 * HOUR}`,
    `exam:${NOW + days * 24 * HOUR}:Sample|Final|A`,
  ]);
});

test.each([undefined, null, 4, 0, '7', [7]])('a saved %j counts as 3 days', async (value) => {
  await choose(value);
  await save(item(1, 72), item(2, 73));
  await updateAlerts();
  expect(sentKeys()).toEqual(['1']);
});

test('more days announce at once what is new in the range, and nothing twice', async () => {
  await save(item(1, 70), item(2, 150));
  await updateAlerts();
  await choose(7);
  await updateAlerts();
  await updateAlerts();
  expect(sentKeys()).toEqual(['1', '2']);
});

test('fewer days announce a deadline again when it comes that close, once', async () => {
  await save(item(1, 50));
  await updateAlerts();
  await choose(1);
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
  vi.setSystemTime(NOW + 26 * HOUR);
  await updateAlerts();
  await updateAlerts();
  expect(sentKeys()).toEqual(['1', '1']);
});

test('a task with an old and a new date is not late, and is announced for the new one', async () => {
  const url = item(1, 0).url;
  await save(item(1, -200), item(2, 40, { url }));
  await updateAlerts();
  expect(badge).toHaveBeenLastCalledWith({ text: '1' });
  expect(browser.action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: '#1d4e89' });
  expect(notify).toHaveBeenCalledOnce();
});

test('a script in a page of the site cannot ask the worker for anything of ours', async () => {
  const listen = vi.spyOn(browser.runtime.onMessage, 'addListener');
  background.main();
  const listener = listen.mock.calls[0]![0] as (
    m: unknown,
    from: object,
    to: () => void,
  ) => unknown;
  const ask = { ask: { courseId: 1, courseName: 'x' } };
  for (const message of ['refresh', 'tracker', 'index', ask]) {
    for (const url of ['https://wwwi.colman.ac.il/yedion/', undefined]) {
      expect(listener(message, { url }, () => {})).toBeUndefined();
    }
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test('a homework list that cannot be read for a moment repeats nothing', async () => {
  await save(item(1, 10));
  await updateAlerts();
  await browser.storage.local.set({ cache: { baseUrl: BASE, items: 'broken', fetchedAt: NOW } });
  await expect(updateAlerts()).rejects.toThrow();
  await browser.storage.local.remove('cache');
  await updateAlerts();
  await save(item(1, 10));
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
});

test('an exam without a time counts from 09:00 with 1 day too', async () => {
  const start = Date.parse('2027-01-21T22:00:00Z');
  await choose(1);
  await saveExams([exam(0, { start, timed: false })]);
  vi.setSystemTime(start + 9 * HOUR - 24 * HOUR - 1);
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
  vi.setSystemTime(start + 9 * HOUR - 24 * HOUR);
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
});

test('the background checks again when the number of days changes', async () => {
  await save(item(1, 100));
  fetchMock.mockRejectedValue(new TypeError('offline'));
  background.main();
  await choose(7);
  await vi.waitFor(() => expect(sentKeys()).toEqual(['1']));
});

test.each([
  [23, 'מחר'],
  [5, 'היום'],
])('a deadline %i hours ahead is %s, by the calendar in Israel', async (hours, word) => {
  await save(item(1, hours));
  await updateAlerts();
  expect((notify.mock.calls[0]![1] as { title: string }).title).toContain(`מועד הגשה ${word} · `);
});

test('the number of minutes: an allowed one, or 30', async () => {
  for (const [saved, minutes] of [
    [15, 15],
    [180, 180],
    [undefined, 30],
    [45, 30],
    ['60', 30],
  ]) {
    await browser.storage.local.set({ checkMinutes: saved ?? null });
    expect(await checkMinutes()).toBe(minutes);
  }
});

test('the alarm follows the setting, and a matching one is left alone', async () => {
  const create = vi.spyOn(browser.alarms, 'create');
  const periods = async () => (await browser.alarms.getAll()).map((a) => a.periodInMinutes);
  await browser.storage.local.set({ checkMinutes: 60 });
  background.main();
  await vi.waitFor(async () => expect(await periods()).toEqual([60]));
  create.mockClear();
  // The worker starts again.
  background.main();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(create).not.toHaveBeenCalled();
  await browser.storage.local.set({ checkMinutes: 15 });
  await vi.waitFor(async () => expect(await periods()).toEqual([15]));
});

const test1 = (appealBy: string, extra: object = {}) => ({
  key: 'Sample|Final|A',
  course: '900001 Sample',
  lecturer: '',
  name: 'Final',
  sitting: 'A',
  appealBy,
  grade: '88',
  solution: false,
  notebook: false,
  ...extra,
});
const saveTests = (...tests: object[]) =>
  browser.storage.local.set({ tests: { tests, readAt: Date.parse('2027-01-02T10:00:00Z') } });
/** The end of 20 January in Israel. */
const END = Date.parse('2027-01-20T22:00:00Z');

test('the last day to appeal: once, without the grade', async () => {
  await saveTests(test1('23/01/2027'), test1('', { key: 'none' }));
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
  await saveTests(test1('20/01/2027'));
  await updateAlerts();
  await updateAlerts();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0]![0]).toBe(`appeal:${END}:Sample|Final|A`);
  expect(notify.mock.calls[0]![1]).toMatchObject({
    title: 'היום האחרון לערעור: מחר · יום ד׳, 20 בינו׳',
  });
  expect(sentMessage()).toBe(
    'Sample · Final · מועד A\nלפי מידע-נט מ: 2 בינו׳ 2027. ייתכן שהתאריך השתנה.',
  );
});

test.each([
  ['today, until its end', '19/01/2027', {}, 1],
  ['yesterday', '18/01/2027', {}, 0],
  ['no grade and no files', '20/01/2027', { grade: 'טרם' }, 0],
  ['files without a grade', '20/01/2027', { grade: 'טרם', notebook: true }, 1],
  ['a questionnaire without a grade', '20/01/2027', { grade: '', solution: true }, 1],
])('appeal %s', async (_, date, extra, times) => {
  vi.setSystemTime(Date.parse('2027-01-19T21:59:00Z'));
  await saveTests(test1(date, extra));
  await updateAlerts();
  expect(notify).toHaveBeenCalledTimes(times);
});

test('appeals need מידע-נט access and the reminders switch', async () => {
  await saveTests(test1('20/01/2027'));
  vi.mocked(browser.permissions.contains).mockResolvedValue(false as never);
  await updateAlerts();
  vi.mocked(browser.permissions.contains).mockResolvedValue(true as never);
  await browser.storage.local.set({ reminders: false });
  await updateAlerts();
  expect(notify).not.toHaveBeenCalled();
});

test('clicking an appeal reminder opens the grades', async () => {
  await openReminder(`appeal:${END}:Sample|Final|A`);
  expect(openTab).toHaveBeenCalledWith({
    url: 'chrome-extension://id/dashboard.html#tests/grades',
  });
});

test('a notification opens its course, when exactly one matches', async () => {
  const course = (id: number, name: string) => ({ id, name, activities: [] });
  await browser.storage.local.set({
    baseUrl: BASE,
    tracker: {
      baseUrl: BASE,
      fetchedAt: NOW,
      courses: [course(7, '2027 א אלגברה כהן דנה'), course(8, '2027 א כימיה כהן דנה')],
    },
    tests: { readAt: NOW, tests: [{ key: '1|א', course: '900001 כימיה' }] },
  });
  const opens = async (key: string, hash: string) => {
    await openReminder(key);
    expect(openTab).toHaveBeenLastCalledWith({
      url: `chrome-extension://id/dashboard.html#${hash}`,
    });
  };
  await opens(`exam:${NOW}:900000 אלגברה|מבחן|א`, 'tests/exams/7');
  await opens(`appeal:${NOW}:1|א`, 'tests/grades/8');
  await opens(`grades:${NOW}:8`, 'tests/grades/8');
  await opens(`grades:${NOW}`, 'tests/grades');
  await opens(`exam:${NOW}:900002 אחר|מבחן|א`, 'tests/exams');
});
