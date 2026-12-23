import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getForumPosts, getMaxGrade, type OverviewActivity } from '../../lib/moodle/moodleClient';
import {
  loadTracker,
  readTracker,
  toActivity,
  displayOrder,
  courseOrder,
  isOpen,
  markFinished,
  statusLabel,
  type Activity,
} from '../../lib/moodle/tracker';
import type { Item } from '../../lib/moodle/items';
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
    if (methodname === 'core_course_get_updates_since') return json(ok({ instances: [] }));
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

const NOW = 1000;

test.each([
  ['הוגש למתן ציון', undefined, 500, 'submitted'],
  ['Submitted for grading', undefined, 500, 'submitted'],
  ['הוגש למתן ציון', '80', 500, 'graded'],
  ['Submitted for grading', 'Passed', 500, 'graded'],
  ['Graded', '80', undefined, 'graded'],
  [undefined, '8', undefined, 'graded'],
  ['טרם הוגש', undefined, 500, 'pastDue'],
  ['No submission', undefined, 500, 'pastDue'],
  ['טרם הוגש', undefined, 2000, 'notSubmitted'],
  ['No submission', undefined, 2000, 'notSubmitted'],
  ['טרם הוגש', undefined, undefined, 'notSubmitted'],
  ['No submission', undefined, undefined, 'notSubmitted'],
  ['טרם הוגש', '0', 2000, 'notSubmitted'],
  ['Draft (not submitted)', undefined, 500, 'other'],
  ['Reopened', '60', 500, 'other'],
  ['לא הוגש למתן ציון', '60', 500, 'other'],
  [undefined, undefined, 500, undefined],
] as const)('status %s, grade %s, due %s is labelled %s', (status, grade, due, label) => {
  expect(statusLabel({ status, grade, due }, NOW)).toBe(label);
});

test('rows show open work first, soonest first, then the rest, newest first', () => {
  const row = (id: number, due?: number, status?: string): Activity => ({
    id,
    kind: 'assign',
    title: '',
    url: '',
    due,
    status,
  });
  const stored = [
    row(1),
    row(2, 100, 'טרם הוגש'),
    row(3, 500, 'הוגש למתן ציון'),
    row(4, undefined, 'טרם הוגש'),
    row(5, 3000, 'טרם הוגש'),
    row(6, 2000, 'טרם הוגש'),
    row(7, 900),
  ];
  // 2 is past due without a grade: before the finished work.
  expect(displayOrder(stored, NOW).map((a) => a.id)).toEqual([6, 5, 4, 2, 7, 3, 1]);
  expect(stored.map((a) => a.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test('a quiz that is still open counts as open work', () => {
  const quiz = (id: number, due?: number, grade?: string) =>
    ({ id, kind: 'quiz', title: '', url: '', due, grade }) as const;
  const list = [quiz(1, 50), quiz(2, 300), quiz(3, 200), quiz(4), quiz(5, 400, '90')];
  expect(displayOrder(list, 100).map((a) => a.id)).toEqual([3, 2, 5, 1, 4]);
});

test('a graded past-due row is finished work', () => {
  const row = (id: number, due: number, grade?: string) =>
    ({ id, kind: 'assign', title: '', url: '', status: 'טרם הוגש', due, grade }) as const;
  expect(displayOrder([row(1, 900, '0'), row(2, 100)], NOW).map((a) => a.id)).toEqual([2, 1]);
});

test('courses go by their soonest open date, the rest keep their order', () => {
  const course = (id: number, due?: number, status = 'טרם הוגש') => ({
    id,
    name: '',
    activities: [{ id, kind: 'assign' as const, title: '', url: '', status, due }],
  });
  const list = [
    course(1),
    course(2, 500),
    course(3, 3000),
    course(4, 2000),
    course(5, 1500, 'הוגש למתן ציון'),
  ];
  expect(courseOrder(list, NOW).map((c) => c.id)).toEqual([4, 3, 1, 2, 5]);

  // Failed courses and open work without a date (a tie) come before those with nothing open.
  const undated = [
    { id: 6, name: '', activities: [] },
    { id: 7, name: '', activities: [], failed: true as const },
    course(1),
    course(2, 3000),
  ];
  expect(courseOrder(undated, NOW).map((c) => c.id)).toEqual([2, 7, 1, 6]);
});

const listPage = (rows: string) =>
  `<body  id='page-mod-forum-view' class='x' data-bs-theme='light' ><table>${rows}</table>`;
const row = (id: number, title: string, time = true) => `
  <tr class="discussion" data-region="discussion-list-item" data-discussionid="${id}">
    <th><a class="w-100" href="https://x/mod/forum/discuss.php?d=${id}" title="${title}">short</a></th>
    <td><a href="https://x/mod/forum/discuss.php?d=${id}&amp;parent=1" title="reply">1</a></td>
    <td>${time ? `<time id="time-created-${id}" data-timestamp="1796630400">d</time>` : ''}</td>
  </tr>`;
const forum = async (html: string) => {
  fetchMock.mockReset().mockResolvedValue(new Response(html));
  return getForumPosts(BASE, 9);
};

test('forum list: only titles about grades, with their time', async () => {
  const rows =
    row(1, 'ציון מבחן &quot;א&quot;') +
    row(2, 'שינוי חדר') +
    row(3, 'ציונים', false) +
    row(4, 'Final Grades') +
    row(5, 'Upgrade');
  expect(await forum(listPage(rows))).toEqual([
    { id: 1, title: 'ציון מבחן "א"', at: 1_796_630_400_000 },
    { id: 3, title: 'ציונים', at: undefined },
    { id: 4, title: 'Final Grades', at: 1_796_630_400_000 },
  ]);
  expect(String(fetchMock.mock.calls[0]![0])).toBe(`${BASE}/mod/forum/view.php?id=9`);
});

test('forum list: either kind of quotes', async () => {
  const single = `<tr data-region='discussion-list-item' data-discussionid='8'>
    <a href='${BASE}/mod/forum/discuss.php?d=8' title='ציון "א"'>x</a>
    <time id='time-created-8' data-timestamp='5'>d</time></tr>`;
  const html = `<body id="page-mod-forum-view">${single}${row(9, "ציון א'")}`;
  expect(await forum(html)).toEqual([
    { id: 8, title: 'ציון "א"', at: 5000 },
    { id: 9, title: "ציון א'", at: 1_796_630_400_000 },
  ]);
});

test('forum list: attribute order does not matter', async () => {
  const html = listPage(`<tr data-discussionid="8" data-region="discussion-list-item" class="a">
    <a title="ציון" aria-label="ציון" href="${BASE}/mod/forum/discuss.php?d=8" class="d">x</a>
    <time data-timestamp="5" class="t" id="time-created-8">d</time></tr>`);
  expect(await forum(html)).toEqual([{ id: 8, title: 'ציון', at: 5000 }]);
});

test.each([
  ['no rows', listPage(''), []],
  ['another page', `<body id="page-login-index">${row(1, 'ציון')}`, undefined],
  ['rows that cannot be read', listPage('<tr data-region="discussion-list-item"></tr>'), undefined],
])('forum list: %s', async (_, html, posts) => {
  expect(await forum(html)).toEqual(posts);
});

/** Each course has one forum, cmid 900 + course. */
function serveForums(page: (cmid: number) => Response, completion?: string, name = 'לוח הודעות') {
  const items = completion ? [{ key: 'completion', name: 'x', contentjson: completion }] : [];
  serve((id, modname) =>
    modname === 'forum'
      ? ok({ activities: [{ ...activity(items), name, cmid: 900 + id }] })
      : answer(modname),
  );
  const moodle = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init) =>
    String(url).includes('/mod/forum/')
      ? page(Number(new URL(String(url)).searchParams.get('id')))
      : moodle(url, init),
  );
}
const requested = () => fetchMock.mock.calls.map(([u]) => String(u));

test('grade posts are saved, and kept when the forum later fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const good = () => new Response(listPage(row(1, 'ציון') + row(2, 'אחר')));
  serveForums(good);
  let result = await loadTracker();
  const saved = [{ id: 1, title: 'ציון', at: 1_796_630_400_000 }];
  expect(result.ok && result.tracker.courses[0]!.gradePosts).toEqual(saved);
  expect(result.ok && result.tracker.courses[0]!.gradePostsFailed).toBeUndefined();
  expect(JSON.stringify(await browser.storage.local.get('tracker'))).not.toContain('אחר');
  expect(requested().join()).not.toContain('discuss.php');

  for (const bad of [
    () => new Response('', { status: 500 }),
    () => Object.defineProperty(new Response(''), 'type', { value: 'opaqueredirect' }),
    () => new Response('<body id="other">'),
  ]) {
    serveForums(bad);
    result = await loadTracker();
    expect(result.ok && result.tracker.courses[0]).toMatchObject({
      gradePosts: saved,
      gradePostsFailed: true,
    });
    expect(result.ok && result.tracker.courses[0]!.activities).toHaveLength(2);
  }
});

test('a course that fails to load keeps its saved posts', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  serveForums(() => new Response(listPage(row(1, 'ציון'))));
  await loadTracker();
  serve((_, modname) => (modname === 'quiz' ? denied : answer(modname)));
  const result = await loadTracker();
  expect(result.ok && result.tracker.courses[0]).toMatchObject({
    failed: true,
    gradePostsFailed: true,
    gradePosts: [{ id: 1 }],
  });
});

test('a forum that viewing would mark as done is never opened', async () => {
  serveForums(() => new Response(listPage('')), '{"details":[{"rulename":"completionview"}]}');
  const result = await loadTracker();
  expect(result.ok && result.tracker.courses[0]!.gradePostsFailed).toBe(true);
  expect(requested().filter((u) => u.includes('/mod/forum/'))).toEqual([]);
});

test('only the announcement board is opened: other forums can show a whole post', async () => {
  serveForums(() => new Response(listPage(row(1, 'ציון'))), undefined, 'פורום ציונים');
  const result = await loadTracker();
  expect(result.ok && result.tracker.courses[0]).toMatchObject({
    gradePosts: [],
    gradePostsFailed: true,
  });
  expect(requested().filter((u) => u.includes('/mod/forum/'))).toEqual([]);
});

test('forum list: an exercise named "with a grade" is not a grade post', async () => {
  const rows = row(1, 'תזכורת ועדכון לגבי התרגיל ה-1 עם ציון') + row(2, 'ציוני תרגיל 1 עם ציון');
  expect((await forum(listPage(rows)))!.map((p) => p.id)).toEqual([2]);
});

test('marathon posts come from the same board page, and stay when it later fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  serveForums(
    () => new Response(listPage(row(1, 'מרתון 24/12/26') + row(2, 'ציון') + row(3, 'שינוי חדר'))),
  );
  const first = await loadTracker();
  const marathons = [
    {
      id: 1,
      title: 'מרתון 24/12/26',
      at: 1_796_630_400_000,
      date: Date.parse('2026-12-23T22:00:00Z'),
    },
  ];
  const course = first.ok ? first.tracker.courses[0]! : undefined;
  expect(course!.marathons).toEqual(marathons);
  expect(course!.gradePosts!.map((p) => p.id)).toEqual([2]);
  expect(JSON.stringify(await browser.storage.local.get())).not.toContain('שינוי חדר');
  expect(requested().join()).not.toContain('discuss.php');
  // One request per board.
  expect(requested().filter((u) => u.includes('/mod/forum/'))).toHaveLength(3);

  serveForums(() => new Response('', { status: 500 }));
  const second = await loadTracker();
  expect(second.ok && second.tracker.courses[0]).toMatchObject({
    marathons,
    gradePostsFailed: true,
  });

  serve((_, modname) => (modname === 'quiz' ? denied : answer(modname)));
  const third = await loadTracker();
  expect(third.ok && third.tracker.courses[0]).toMatchObject({ failed: true, marathons });
});

test('a dated quiz missing from the homework list is finished, but only where the list can tell', () => {
  const DAY = 86_400_000;
  const quiz = (id: number, due?: number) => ({
    id,
    kind: 'quiz' as const,
    title: '',
    url: '',
    due,
  });
  const item = (id: number) => ({ url: `https://m.example/mod/quiz/view.php?id=${id}` }) as Item;
  const courses = [
    {
      id: 1,
      name: '',
      activities: [
        quiz(1, NOW + DAY),
        quiz(2, NOW + DAY),
        quiz(3, NOW + 61 * DAY),
        quiz(4),
        { ...quiz(5, NOW + DAY), kind: 'assign' as const, status: 'טרם הוגש' },
      ],
    },
  ];
  const [course] = markFinished(courses, { items: [item(2)], fetchedAt: NOW });
  expect(course!.activities.filter((a) => a.finished).map((a) => a.id)).toEqual([1]);
  expect(course!.activities.filter((a) => isOpen(a, NOW)).map((a) => a.id)).toEqual([2, 3, 5]);
});
