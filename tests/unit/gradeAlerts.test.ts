import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import background from '../../entrypoints/background';
import { openReminder } from '../../lib/alerts';
import { checkGrades } from '../../lib/gradeAlerts';
import { readKnownGrades } from '../../lib/moodle/knownGrades';
import { loadTracker } from '../../lib/moodle/tracker';
import he from '../../public/_locales/he/messages.json';
import denied from '../fixtures/error-accessdenied.json';

const BASE = 'https://moodle.example.ac.il';
const NOW = Date.parse('2027-01-19T10:00:00Z');
const HOUR = 3_600_000;

const fetchMock = vi.fn<typeof fetch>();
const notify = vi.fn();
const openTab = vi.fn();
const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
const json = (value: unknown) => new Response(JSON.stringify(value));
const ok = (data: unknown) => [{ error: false, data }];

/** Course ID to the grades of its assignments, by activity ID. */
let grades: Record<number, Record<number, string>>;
let failing: number[];
let courseName: (id: number) => string;

const activity = ([id, grade]: [string, string]) => ({
  cmid: Number(id),
  name: `Task ${id}`,
  url: `${BASE}/mod/assign/view.php?id=${id}`,
  items: [{ key: 'Grade', name: 'Grade', contentjson: JSON.stringify({ content: grade }) }],
});

beforeEach(async () => {
  fakeBrowser.reset();
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  for (const mock of [fetchMock, notify, openTab]) mock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.permissions, {
    contains: vi.fn().mockResolvedValue(true),
    onAdded: event(),
    onRemoved: event(),
  });
  Object.assign(browser.notifications, {
    create: notify,
    clear: vi.fn().mockResolvedValue(true),
    onClicked: event(),
  });
  Object.assign(browser.action, {
    setBadgeText: vi.fn(),
    setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
  });
  Object.assign(browser.tabs, { create: openTab });
  Object.assign(browser.runtime, { getURL: (path: string) => `chrome-extension://id${path}` });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  await browser.storage.local.set({ baseUrl: BASE });
  grades = { 1: { 11: '93.00' }, 2: { 21: '-' } };
  failing = [];
  courseName = (id) => `Course ${id}`;
  fetchMock.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/my/')) return new Response('{"sesskey":"abc","userId":7}');
    if (String(url).includes('/view.php')) return new Response('');
    const [{ methodname, args }] = JSON.parse(String(init!.body));
    switch (methodname) {
      case 'core_course_get_enrolled_courses_by_timeline_classification':
        return json(ok({ courses: [1, 2].map((id) => ({ id, fullname: courseName(id) })) }));
      case 'core_courseformat_get_overview_information': {
        if (failing.includes(args.courseid)) return json(denied);
        const own = args.modname === 'assign' ? Object.entries(grades[args.courseid]!) : [];
        return json(ok({ activities: own.map(activity) }));
      }
      case 'core_calendar_get_action_events_by_timesort':
        return json(ok({ events: [], lastid: null }));
      default:
        return json(ok({ instances: [] }));
    }
  });
});

const later = () => vi.setSystemTime(Date.now() + 6 * HOUR + 1);
const check = () => {
  later();
  return checkGrades();
};
const message = () =>
  (notify.mock.calls.at(-1)![1] as { message: string }).message.replace(/[\u2068\u2069]/g, '');

test('silent the first time; a new grade and a changed one alert once, without the grade', async () => {
  await check();
  expect(notify).not.toHaveBeenCalled();
  expect((await readKnownGrades(BASE))!.checkedAt).toBe(Date.now());

  grades[2] = { 21: '77.00' };
  await check();
  await check();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0]![0]).toMatch(/^grades:\d+:2$/);
  expect(notify.mock.calls[0]![1]).toMatchObject({ title: 'ציון חדש או מעודכן ב-Moodle' });
  expect(message()).toBe('Task 21 · Course 2');
  expect(JSON.stringify(notify.mock.calls)).not.toContain('77');

  grades = { 1: { 11: '94.00', 12: '1', 13: '2' }, 2: { 21: '78.00' } };
  await check();
  expect(message().split('\n')).toHaveLength(4);
  expect(message()).toContain('ועוד 1');
  expect(notify.mock.calls.at(-1)![1]).toMatchObject({
    title: 'ציונים חדשים או מעודכנים ב-Moodle: 4',
  });
});

test('the notification uses short course names, and they are not saved', async () => {
  courseName = (id) => `2027 א Course${id} Dana Levi`;
  await browser.storage.local.set({ tests: { tests: [{ course: 'Course1' }] } });
  await check();
  grades[1] = { 11: '94.00' };
  await check();
  expect(message()).toBe('Task 11 · Course1');
  expect(JSON.stringify(await readKnownGrades(BASE))).not.toContain('Course');
});

test('a grade that disappears and returns is not new', async () => {
  await check();
  grades[1] = { 11: '-' };
  await check();
  grades[1] = { 11: '93.00' };
  await check();
  expect(notify).not.toHaveBeenCalled();
});

test('a failed course keeps its entry, and recovers without old alerts', async () => {
  await check();
  const { checkedAt } = (await readKnownGrades(BASE))!;
  failing = [1];
  await check();
  expect((await readKnownGrades(BASE))!).toMatchObject({ checkedAt, triedAt: Date.now() });
  failing = [];
  await check();
  expect(notify).not.toHaveBeenCalled();
});

test('a failed notification is tried again', async () => {
  await check();
  grades[1] = { 11: '94.00' };
  notify.mockRejectedValueOnce(new Error('blocked'));
  await expect(check()).rejects.toThrow('blocked');
  await check();
  await check();
  expect(notify).toHaveBeenCalledTimes(2);
});

test('what the dashboard loaded is not announced', async () => {
  await check();
  grades[1] = { 11: '94.00' };
  failing = [2];
  await loadTracker();
  failing = [];
  await check();
  expect(notify).not.toHaveBeenCalled();
});

test('under 6 hours, or switched off, nothing is asked', async () => {
  await check();
  fetchMock.mockClear();
  vi.setSystemTime(Date.now() + 6 * HOUR);
  await checkGrades();
  await browser.storage.local.set({ gradeAlerts: false });
  await check();
  expect(fetchMock).not.toHaveBeenCalled();
});

const alarm = { name: 'refresh', scheduledTime: NOW, persistAcrossSessions: true };

test('the alarm checks, switching on starts silently, and the dashboard load loses nothing', async () => {
  await browser.storage.local.set({
    gradeAlerts: false,
    knownGrades: { baseUrl: BASE, triedAt: 0, courses: { 1: {} } },
  });
  background.main();
  await browser.storage.local.set({ gradeAlerts: true });
  await vi.waitFor(async () => expect(await readKnownGrades(BASE)).toBeUndefined());

  // Hold the check in the middle, and ask for the dashboard meanwhile.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const reply = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init) => {
    if (String(init?.body).includes('overview_information')) await held;
    return reply(url, init);
  });
  const asked = (method: string) =>
    fetchMock.mock.calls.filter(([, init]) => String(init?.body).includes(method)).length;
  await fakeBrowser.alarms.onAlarm.trigger(alarm);
  await vi.waitFor(() => expect(asked('overview_information')).toBeGreaterThan(0));
  const listed = asked('enrolled_courses');
  void fakeBrowser.runtime.onMessage.trigger(
    'tracker',
    { url: fakeBrowser.runtime.getURL('/dashboard.html') },
    () => {},
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  // The dashboard load waits its turn.
  expect(asked('enrolled_courses')).toBe(listed);
  release();
  await vi.waitFor(async () => expect(asked('enrolled_courses')).toBe(listed + 1));
  await vi.waitFor(async () => {
    const known = await readKnownGrades(BASE);
    expect(known?.checkedAt).toBeDefined();
    expect(known!.courses).toEqual({ 1: { 11: '93.00' }, 2: {} });
  });
  expect(notify).not.toHaveBeenCalled();
});

test('clicking the notification opens what is new', async () => {
  await openReminder(`grades:${NOW}`);
  expect(openTab).toHaveBeenCalledWith({
    url: 'chrome-extension://id/dashboard.html#tests/grades',
  });
});
