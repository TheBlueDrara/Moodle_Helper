import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getMaxGrade, type OverviewActivity } from '../../lib/moodleClient';
import { loadTracker, readTracker, toActivity } from '../../lib/tracker';
import denied from '../fixtures/error-accessdenied.json';
import loggedOut from '../fixtures/error-servicerequireslogin.json';
import overview from '../fixtures/overview-assign.json';

const BASE = 'https://moodle.example.ac.il';
const [first, second] = overview[0]!.data.activities as OverviewActivity[];

const basic = (key: string, content: string, name = key) => ({
  key,
  name,
  contentjson: JSON.stringify({ value: content, datatype: 'string', content }),
});
const activity = (items: OverviewActivity['items']): OverviewActivity => ({
  ...first!,
  items,
});

test('reads due date, status and the Hebrew grade column', () => {
  expect(toActivity(first!, 'assign', BASE)).toEqual({
    id: 501,
    kind: 'assign',
    title: 'מטלה לדוגמה 1',
    url: `${BASE}/mod/assign/view.php?id=501`,
    due: 1_800_000_000_000,
    status: 'הוגש למתן ציון',
    grade: '95.00',
  });
});

test('"-" and missing columns become empty', () => {
  const none = { due: undefined, grade: undefined };
  expect(toActivity(second!, 'assign', BASE)).toMatchObject(none);
  expect(toActivity(activity([]), 'quiz', BASE)).toMatchObject({ ...none, status: undefined });
});

test('joins several grades, also with English labels', () => {
  const items = [basic('Grade', '80'), basic('Feedback grade', ''), basic('Other', 'Passed')];
  expect(toActivity(activity(items), 'quiz', BASE).grade).toBe('80, Passed');
  // Only a column whose key is its own label is a grade.
  expect(toActivity(activity([basic('completion', 'x', 'Status')]), 'quiz', BASE).grade).toBe(
    undefined,
  );
});

test('foreign or missing links fall back to the dashboard', () => {
  for (const url of ['https://evil.example/x', null]) {
    expect(toActivity({ ...first!, url }, 'assign', BASE).url).toBe(`${BASE}/my/`);
  }
});

test.each([
  ['duedate', 'not json'],
  ['duedate', '{"content":"soon"}'],
  ['submissionstatus', '{'],
])('unreadable %s is an error, not a blank', (key, contentjson) => {
  const raw = activity([{ key, name: 'x', contentjson }]);
  expect(() => toActivity(raw, 'assign', BASE)).toThrow('UNEXPECTED_SHAPE');
});

const fetchMock = vi.fn<typeof fetch>();
const json = (value: unknown) => new Response(JSON.stringify(value));
const ok = (data: unknown) => [{ error: false, data }];

beforeEach(async () => {
  fakeBrowser.reset();
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(true) });
  await browser.storage.local.set({ baseUrl: BASE });
});

function serve(reply: (courseid: number, modname: string) => unknown) {
  const courses = [1, 2, 3].map((id) => ({ id, fullname: `Course &amp; ${id}` }));
  fetchMock.mockReset().mockImplementation(async (url, init) => {
    if (String(url).endsWith('/my/')) return new Response('{"sesskey":"abc","userId":7}');
    if (String(url).includes('/view.php')) return new Response('95.00&nbsp;/&nbsp;100.00');
    const [{ methodname, args }] = JSON.parse(String(init!.body));
    if (methodname !== 'core_courseformat_get_overview_information') return json(ok({ courses }));
    return json(reply(args.courseid, args.modname));
  });
}
const answer = (modname: string) => (modname === 'assign' ? overview : ok({ activities: [] }));

test('one broken course does not hide the others', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  serve((id, modname) => (id === 2 && modname === 'quiz' ? denied : answer(modname)));
  const result = await loadTracker();
  const courses = result.ok ? result.tracker.courses : [];
  expect(courses.map((c) => [c.name, c.activities.length, c.failed])).toEqual([
    ['Course & 1', 2, undefined],
    ['Course & 2', 0, true],
    ['Course & 3', 2, undefined],
  ]);
  // Without a due date goes last.
  expect(courses[0]!.activities.map((a) => a.id)).toEqual([501, 502]);
  expect(await readTracker(BASE)).toEqual(result.ok && result.tracker);
  expect(await readTracker('https://other.example.com')).toBeUndefined();
});

test('logout in the middle leaves the saved dashboard untouched', async () => {
  const tracker = { baseUrl: BASE, fetchedAt: 1, courses: [] };
  await browser.storage.local.set({ tracker });
  serve((id, modname) => (id === 2 ? loggedOut : answer(modname)));
  expect(await loadTracker()).toEqual({ ok: false, error: 'NOT_LOGGED_IN' });
  expect(await readTracker(BASE)).toEqual(tracker);
});

test.each([
  ['assign', '8', '<td>8&nbsp;/&nbsp;10</td>', '10'],
  ['assign', '8.50', '<td>8.50\u00a0/\u00a010.00</td>', '10.00'],
  ['assign', '8', '18&nbsp;/&nbsp;10', null],
  ['assign', '8', '1.8&nbsp;/&nbsp;10', null],
  ['assign', '8', '<p>8 / 10, sent 8/10/2026</p>', null],
  ['assign', '8', '<td>8.00</td>', null],
  ['quiz', '80.00', '<h3>Your final grade for this quiz is 80.00/100.00.</h3>', '100.00'],
  ['quiz', '8', '<h3 class="a">הציון הסופי: 8/10.</h3>', '10'],
  ['quiz', '8', '<h3>18/10</h3>', null],
  ['quiz', '8', '<h3>Attempts</h3><p>8/10</p>', null],
  // While attempts are left, the heading has spaces.
  ['quiz', '8.00', '<h3>Highest grade: 8.00 / 10.00.</h3>', '10.00'],
] as const)('maximum of a %s graded %s in %s', async (kind, grade, html, max) => {
  fetchMock.mockReset().mockResolvedValue(new Response(html));
  expect(await getMaxGrade(BASE, kind, 5, grade)).toBe(max);
  expect(String(fetchMock.mock.calls[0]![0])).toBe(`${BASE}/mod/${kind}/view.php?id=5`);
});

const pages = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('/view.php')).length;

/** One course with one assignment graded `grade`, plus an optional completion column. */
function serveOne(grade: string, completion?: string) {
  const items = [basic('Grade', grade)];
  if (completion !== undefined) {
    items.push({ key: 'completion', name: 'Status', contentjson: completion });
  }
  serve((id, modname) =>
    ok({ activities: id === 1 && modname === 'assign' ? [activity(items)] : [] }),
  );
}
const loaded = async () => {
  const result = await loadTracker();
  return result.ok ? result.tracker.courses[0]! : undefined;
};

test.each([
  ['{"hascompletion":true,"details":[{"rulename":"completionview","rulevalue":{}}]}', 0],
  ['not json', 0],
  ['{"hascompletion":true}', 0],
  ['{"hascompletion":true,"details":[{"rulename":"completionsubmit","rulevalue":{}}]}', 1],
])('completion %s: page reads %i', async (completion, reads) => {
  serveOne('95.00', completion);
  expect((await loaded())!.failed).toBeUndefined();
  expect(pages()).toBe(reads);
});

test('a page is read once, and again when the grade changes', async () => {
  serveOne('95.00');
  expect((await loaded())!.activities[0]!.max).toBe('100.00');
  serveOne('95.00');
  expect((await loaded())!.activities[0]!.max).toBe('100.00');
  expect(pages()).toBe(0);
  serveOne('60');
  expect((await loaded())!.activities[0]!.max).toBeNull();
  expect(pages()).toBe(1);
});

test('a failed page read keeps the course and grade, and is tried again', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  serveOne('95.00');
  const answerCalls = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init) =>
    String(url).includes('/view.php') ? new Response('', { status: 500 }) : answerCalls(url, init),
  );
  const course = (await loaded())!;
  expect(course.failed).toBeUndefined();
  expect(course.activities[0]).toMatchObject({ grade: '95.00' });
  expect(course.activities[0]!.max).toBeUndefined();
  serveOne('95.00');
  expect((await loaded())!.activities[0]!.max).toBe('100.00');
});
