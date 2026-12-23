import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from '../../entrypoints/background';
import { badgeFor, openReminder, updateAlerts } from '../../lib/alerts';
import type { Item } from '../../lib/moodle/items';
import en from '../../public/_locales/en/messages.json';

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
    (key: string) => en[key as keyof typeof en]?.message ?? '',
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
    title: 'Homework due in 2 days',
    message: 'Task 1\nCourse',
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
  expect(notify.mock.calls[0]![1]).toMatchObject({ title: 'Exam in 3 days · Fri 22 Jan' });
  expect(sentMessage()).toBe(
    'Sample · Final · Sitting A\n' +
      'From מידע-נט, read on: 2 Jan 2027. The date or room may have changed.\n' +
      'Time: 11:00 · Where: 305',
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
  expect(sentMessage()).toContain('read on: 2 Jan 2027');
  expect(sentMessage()).toContain('Time: Not set yet · Room not set yet.');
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
  expect(openTab).toHaveBeenCalledWith({ url: 'chrome-extension://id/dashboard.html#next' });
});
