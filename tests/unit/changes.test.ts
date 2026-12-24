import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { markSeen, readSeen, whatsNew, type Seen } from '../../lib/moodle/changes';
import { loadTracker, type Tracker } from '../../lib/moodle/tracker';
import denied from '../fixtures/error-accessdenied.json';
import overview from '../fixtures/overview-assign.json';

const BASE = 'https://moodle.example.ac.il';
const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const fetchMock = vi.fn<typeof fetch>();
const json = (value: unknown) => new Response(JSON.stringify(value));
const ok = (data: unknown) => [{ error: false, data }];

beforeEach(async () => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(true) });
  await browser.storage.local.set({ baseUrl: BASE });
});

const update = (id: number, name: string, extra = {}, contextlevel = 'module') => ({
  contextlevel,
  id,
  updates: [{ name, ...extra }],
});
const INSTANCES = [
  update(900, 'discussions', { itemids: [1, 2, 3], timeupdated: 50 }),
  update(950, 'contentfiles'),
  // Hidden from the user: not in the course state.
  update(999, 'contentfiles'),
  update(951, 'submissions', { itemids: [4] }),
  update(952, 'configuration'),
  update(953, 'contentfiles', {}, 'course'),
];
const STATE = [950, 951, 952, 953, 900].map((id) => ({
  id: String(id),
  name: `מודול &amp; ${id}`,
  url: `${BASE}/mod/resource/view.php?id=${id}`,
}));
const BOARD = `<body id="page-mod-forum-view"><table>
  <tr data-region="discussion-list-item" data-discussionid="1">
    <a href="${BASE}/mod/forum/discuss.php?d=1" title="ציון">x</a></tr></table>`;

/** One course. `updates` answers core_course_get_updates_since. */
function serve(updates: () => unknown = () => ok({ instances: INSTANCES, warnings: [] })) {
  fetchMock.mockReset().mockImplementation(async (url, init) => {
    if (String(url).endsWith('/my/')) return new Response('{"sesskey":"abc","userId":7}');
    if (String(url).includes('/mod/forum/view.php')) return new Response(BOARD);
    if (String(url).includes('/view.php')) return new Response('');
    const [{ methodname, args }] = JSON.parse(String(init!.body));
    switch (methodname) {
      case 'core_course_get_updates_since':
        return json(updates());
      case 'core_courseformat_get_state':
        return json(ok(JSON.stringify({ cm: STATE })));
      case 'core_courseformat_get_overview_information': {
        const forum = { name: 'הודעות', cmid: 900, items: [] };
        if (args.modname === 'forum') return json(ok({ activities: [forum] }));
        return json(args.modname === 'assign' ? overview : ok({ activities: [] }));
      }
      default:
        return json(ok({ courses: [{ id: 1, fullname: 'קורס' }] }));
    }
  });
}
const sent = (method: string) =>
  fetchMock.mock.calls
    .filter(([u]) => String(u).includes(`info=${method}`))
    .map(([, init]) => JSON.parse(String(init!.body))[0].args);
const load = async () => {
  const result = await loadTracker();
  if (!result.ok) throw new Error(result.error);
  return result.tracker;
};

test('first run: a week back, baseline saved, posts and files without reading a post', async () => {
  serve();
  const tracker = await load();
  expect(sent('core_course_get_updates_since')).toEqual([
    { courseid: 1, since: (NOW - 7 * DAY) / 1000, filter: [] },
  ]);
  expect(tracker.firstRun).toBe(true);
  expect(tracker.courses[0]!.changes).toEqual({
    at: NOW,
    files: [{ id: 950, title: 'מודול & 950', url: `${BASE}/mod/resource/view.php?id=950` }],
    posts: [
      { id: 1, title: 'ציון', url: `${BASE}/mod/forum/discuss.php?d=1` },
      // Posts 2 and 3: one row for the board.
      { id: 900, url: `${BASE}/mod/forum/view.php?id=900`, at: 50_000 },
    ],
  });
  expect(fetchMock.mock.calls.map(([u]) => String(u)).join()).not.toContain('discuss.php');
  const seen = (await readSeen(BASE))!;
  expect(seen.courses[1]!.since).toBe(NOW - 7 * DAY);
  expect(seen.courses[1]!.baseline[501]).toEqual({ due: 1_800_000_000_000, grade: '95.00' });
  // No grade or deadline rows: grade post first, then the rest.
  expect(whatsNew(tracker, seen).map((r) => r.key)).toEqual(['post-1', 'post-900', 'file-950']);
  expect((await load()).firstRun).toBeUndefined();
});

test('the course state is read only for a file or post change', async () => {
  serve(() => ok({ instances: [update(951, 'submissions')] }));
  expect((await load()).courses[0]!.changes).toEqual({ at: NOW, files: [], posts: [] });
  expect(sent('core_courseformat_get_state')).toEqual([]);
});

test.each([
  ['an error', () => denied],
  ['another shape', () => ok({ nothing: 1 })],
])('%s keeps the older changes and the assignments', async (_, bad) => {
  serve();
  const older = (await load()).courses[0]!.changes;
  serve(bad);
  vi.mocked(Date.now).mockReturnValue(NOW + 1000);
  const course = (await load()).courses[0]!;
  expect(course.changesFailed).toBe(true);
  // Storage drops undefined fields, which toEqual ignores.
  expect(course.changes).toEqual(older);
  expect(course.failed).toBeUndefined();
  expect(course.activities).toHaveLength(2);
});

test('Seen starts from the fetch time, and hides what was saved before it', async () => {
  serve();
  const tracker = await load();
  const before = (await readSeen(BASE))!;
  const seen = markSeen(tracker, before);
  expect(seen.courses[1]!.since).toBe(NOW);
  expect(whatsNew(tracker, seen)).toEqual([]);
  // Undo: the old value was not touched.
  expect(before.courses[1]!.since).toBe(NOW - 7 * DAY);

  // A later failed check keeps the old changes, which were seen.
  await browser.storage.local.set({ seen });
  serve(() => denied);
  vi.mocked(Date.now).mockReturnValue(NOW + 1000);
  const failed = await load();
  expect(whatsNew(failed, seen)).toEqual([]);
  // And a failed course keeps its start.
  expect(markSeen(failed, seen).courses[1]).toEqual(seen.courses[1]);
});

test('Seen during a refresh loses nothing the refresh found', async () => {
  serve();
  const onScreen = await load();
  vi.mocked(Date.now).mockReturnValue(NOW + 1000);
  serve(() => {
    // Pressed while this check is on its way.
    void browser.storage.local.set({ seen: markSeen(onScreen, undefined) });
    return ok({ instances: INSTANCES });
  });
  const tracker = await load();
  const seen = (await readSeen(BASE))!;
  expect(seen.courses[1]!.since).toBe(NOW);
  expect(whatsNew(tracker, seen)).toHaveLength(3);
});

test('Seen covers grades and deadlines of a course whose files could not be checked', async () => {
  serve(() => denied);
  const tracker = await load();
  const start = { since: 5, baseline: {} };
  const seen = markSeen(tracker, { baseUrl: BASE, courses: { 1: start } });
  expect(seen.courses[1]!.since).toBe(5);
  expect(whatsNew(tracker, { baseUrl: BASE, courses: { 1: start } })).not.toEqual([]);
  expect(whatsNew(tracker, seen)).toEqual([]);
});

test('a file with grades comes before the other files', () => {
  const file = (id: number, title: string) => ({ id, title, url: '' });
  const titles = ['מצגת', 'תרגיל עם ציון', 'ציוני בוחן 1'];
  const changes = { at: 1, files: titles.map((title, i) => file(i, title)), posts: [] };
  const courses = [{ id: 1, name: '', activities: [], changes }];
  const rows = whatsNew({ baseUrl: BASE, fetchedAt: 1, courses }, undefined);
  expect(rows.map((r) => r.title)).toEqual(['ציוני בוחן 1', 'מצגת', 'תרגיל עם ציון']);
});

test('another site starts over', async () => {
  await browser.storage.local.set({ seen: { baseUrl: 'https://other.example.com', courses: {} } });
  expect(await readSeen(BASE)).toBeUndefined();
});

const row = (id: number, due?: number, grade?: string) => ({
  id,
  kind: 'assign' as const,
  title: `${id}`,
  url: '',
  due,
  grade,
});

test('new and changed grades; moved, added and removed deadlines', () => {
  const tracker: Tracker = {
    baseUrl: BASE,
    fetchedAt: NOW,
    courses: [
      {
        id: 1,
        name: '',
        activities: [
          row(1, 100, '90'),
          row(2, 100, '80'),
          row(3, 200),
          row(4, 300),
          row(5),
          row(6, 100, '70'),
          // Not in the baseline: the grade is new, the deadline is not "moved".
          row(7, 500, '60'),
        ],
      },
    ],
  };
  const seen: Seen = {
    baseUrl: BASE,
    courses: {
      1: {
        since: 0,
        baseline: {
          1: { due: 100 },
          2: { due: 100, grade: '75' },
          3: { due: 100 },
          4: {},
          5: { due: 100 },
          6: { due: 100, grade: '70' },
        },
      },
    },
  };
  expect(
    whatsNew(tracker, seen).map((r) =>
      r.kind === 'deadline' ? [r.title, r.was, r.now] : [r.title, r.kind],
    ),
  ).toEqual([
    ['3', 100, 200],
    ['4', undefined, 300],
    ['5', 100, undefined],
    ['1', 'grade'],
    ['2', 'grade'],
    ['7', 'grade'],
  ]);
});

test('grade posts come first, then other titled posts newest first, then boards', () => {
  const post = (id: number, title?: string, at?: number) => ({ id, url: '', title, at });
  const posts = [post(900), post(1, 'שינוי חדר', 1), post(2, 'ציון', 1), post(3, 'מרתון', 2)];
  const changes = { at: 1, files: [], posts };
  const courses = [{ id: 1, name: '', activities: [], changes }];
  const rows = whatsNew({ baseUrl: BASE, fetchedAt: 1, courses }, undefined);
  expect(rows.map((r) => r.key)).toEqual(['post-2', 'post-3', 'post-1', 'post-900']);
});
