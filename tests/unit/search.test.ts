import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  loadSearchList,
  readSearchList,
  search,
  toSearchItems,
  directUrl,
  type SearchList,
} from '../../lib/moodle/search';
import denied from '../fixtures/error-accessdenied.json';

const BASE = 'https://moodle.example.ac.il';
const course = (id: number, name: string, items: string[], fullName = name) => ({
  id,
  name,
  fullName,
  items: items.map((n, i) => ({ id: id * 100 + i, name: n, url: `${BASE}/x`, section: 'שבוע 3' })),
});
const names = (query: string, ...courses: SearchList['courses']) =>
  search(query, BASE, courses)?.items.map((h) => h.name) ?? [];

test.each([
  ['מטלה', 'המטלה הראשונה', true],
  ['המטלה', 'מטלה', true],
  ['שלום', 'שָׁלוֹם', true],
  ['סיכומ', 'סיכום', true],
  ['1', 'תרגיל 2027', false],
  ['1', 'תרגיל 1.', true],
  ['קוח', 'קו"ח', true],
  ['קו״ח', 'קוח', true],
  ['בית ספר', 'בית־ספר', true],
  ['SQL', 'sql basics', true],
])('%s in %s: %s', (query, name, found) => {
  // Two characters at least, so a number is tried with a second word.
  const q = query.length < 2 ? `תרגיל ${query}` : query;
  expect(names(q, course(1, 'x', [name])).length).toBe(found ? 1 : 0);
});

test('under 2 characters there is no search', () => {
  expect(search(' " א ', BASE, [course(1, 'x', ['א'])])).toBeUndefined();
});

test('several words match across name, section and course; names come first', () => {
  const a = course(1, 'אלגברה', ['דף', 'תרגיל שבוע 3 אלגברה']);
  expect(names('אלגברה תרגיל שבוע', a)).toEqual(['תרגיל שבוע 3 אלגברה']);
  expect(names('אלגברה שבוע', a)).toEqual(['תרגיל שבוע 3 אלגברה', 'דף']);
  expect(names('שבוע', course(1, 'x', ['א', 'ב']), course(2, 'y', ['שבוע']))).toEqual([
    'שבוע',
    'א',
    'ב',
  ]);
});

test('a lecturer finds the course first, then its items', () => {
  const c = course(1, 'אלגברה', ['דף'], '2027 א אלגברה ישראל ישראלי');
  expect(names('ישראלי', c)).toEqual(['אלגברה', 'דף']);
});

test('at most 20 items and 3 מידע-נט screens', () => {
  const many = search('תרגיל', BASE, [course(1, 'x', Array(25).fill('תרגיל'))])!;
  expect([many.items.length, many.capped]).toEqual([20, true]);
  expect(search('ציונ', BASE, [])!.screens).toHaveLength(3);
  expect(search('אישור לימודים', BASE, [])!.screens.map((s) => s.name)).toEqual([
    'אישורים ומסמכים',
  ]);
});

test('items: labels skipped, locked or linkless ones go to the course, foreign links are unused', () => {
  const items = toSearchItems(
    {
      cm: [
        { id: '1', name: 'label', module: 'label' },
        { id: '2', name: 'no url' },
        { id: '3', name: 'locked', url: `${BASE}/mod/page/view.php?id=3`, uservisible: false },
        { id: '4', name: 'away', url: 'https://evil.example/x' },
        { id: '5', name: 'A &amp; B', url: `${BASE}/mod/url/view.php?id=5`, sectionid: '9' },
      ],
    },
    BASE,
    7,
  );
  const coursePage = `${BASE}/course/view.php?id=7`;
  expect(items.map((i) => [i.name, i.url])).toEqual([
    ['no url', coursePage],
    ['locked', coursePage],
    ['away', `${BASE}/my/`],
    ['A & B', `${BASE}/mod/url/view.php?id=5`],
  ]);
});

test('links go straight to a file or an outside tool, as on the course page', () => {
  const direct = (path: string) => directUrl(`${BASE}/mod/${path}`).slice(`${BASE}/mod/`.length);
  expect(direct('resource/view.php?id=5')).toBe('resource/view.php?id=5&redirect=1');
  expect(direct('url/view.php?id=5')).toBe('url/view.php?id=5&redirect=1');
  expect(direct('lti/view.php?id=5')).toBe('lti/launch.php?id=5');
  // Saved in a study pack already, or a type with a page of its own.
  for (const path of [
    'resource/view.php?id=5&redirect=1',
    'lti/launch.php?id=5',
    'page/view.php?id=5',
  ])
    expect(direct(path)).toBe(path);
  const items = [{ id: 5, name: 'סילבוס', url: `${BASE}/mod/resource/view.php?id=5` }];
  expect(search('סילבוס', BASE, [{ id: 1, name: 'x', items }])!.items[0]!.url).toContain(
    'redirect=1',
  );
});

const fetchMock = vi.fn<typeof fetch>();
const json = (value: unknown) => new Response(JSON.stringify(value));
const ok = (data: unknown) => [{ error: false, data }];

function serve(failing: number[] = []) {
  fetchMock.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/my/')) return new Response('{"sesskey":"abc","userId":7}');
    const [{ methodname, args }] = JSON.parse(String(init!.body));
    if (methodname !== 'core_courseformat_get_state') {
      return json(ok({ courses: [1, 2].map((id) => ({ id, fullname: `Course ${id}` })) }));
    }
    if (failing.includes(args.courseid)) return json(denied);
    return json(ok(JSON.stringify({ cm: [{ id: String(args.courseid), name: 'item' }] })));
  });
}

beforeEach(async () => {
  fakeBrowser.reset();
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(true) });
  await browser.storage.local.set({ baseUrl: BASE });
});

test('a failed course keeps its older items; another site has no list', async () => {
  serve();
  await loadSearchList();
  serve([2]);
  await loadSearchList();
  const list = (await readSearchList(BASE))!;
  expect(list.courses.map((c) => [c.items.length, c.failed])).toEqual([
    [1, undefined],
    [1, true],
  ]);
  expect(await readSearchList('https://other.example.com')).toBeUndefined();
});

test('when no course could be loaded the list does not count as loaded', async () => {
  serve([1, 2]);
  await loadSearchList();
  expect((await readSearchList(BASE))!.at).toBe(0);
});

/** `courses`: the item IDs of each course ID; `null` is a course that cannot be listed. */
function list(courses: Record<number, number[] | null>) {
  fetchMock.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/my/')) return new Response('{"sesskey":"abc","userId":7}');
    const [{ methodname, args }] = JSON.parse(String(init!.body));
    if (methodname !== 'core_courseformat_get_state') {
      return json(ok({ courses: Object.keys(courses).map((id) => ({ id: +id, fullname: id })) }));
    }
    const ids = courses[args.courseid as number];
    if (!ids) return json(denied);
    return json(ok(JSON.stringify({ cm: ids.map((id) => ({ id: String(id), name: 'f' })) })));
  });
}
async function load(courses: Parameters<typeof list>[0], now: number) {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  list(courses);
  await loadSearchList();
  const saved = (await readSearchList(BASE))!;
  return Object.fromEntries(
    saved.courses.flatMap((c) => c.items.map((i) => [i.id, i.seen] as const)),
  );
}

test('a file is dated only when the same course was listed well before without it', async () => {
  // The first list ever, and course 3 cannot be listed.
  expect(await load({ 1: [10], 2: [], 3: null }, 100)).toEqual({ 10: undefined });
  // New in a listed course, also an empty one. Not in a course the older list failed or lacks.
  expect(await load({ 1: [10, 11], 2: [20], 3: [30], 4: [40] }, 200)).toEqual({
    10: undefined,
    11: 200,
    20: 200,
    30: undefined,
    40: undefined,
  });
  // A failed course keeps its files with their dates, and the dates stay after it.
  expect((await load({ 1: null }, 300))[11]).toBe(200);
  expect(await load({ 1: [10, 11, 12] }, 400)).toEqual({ 10: undefined, 11: 200, 12: undefined });
  vi.mocked(Date.now).mockRestore();
});

test('a list of another Moodle address dates nothing', async () => {
  const searchIndex = {
    baseUrl: 'https://other.example.com',
    at: 1,
    courses: [{ id: 1, name: '1', items: [] }],
  };
  await browser.storage.local.set({ searchIndex });
  expect(await load({ 1: [10] }, 100)).toEqual({ 10: undefined });
  vi.mocked(Date.now).mockRestore();
});
