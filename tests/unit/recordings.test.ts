import { afterEach, expect, test, vi } from 'vitest';
import { israelTime } from '../../lib/israelTime';
import { parseList, readCourse, toRecordings, type Video } from '../../lib/moodle/recordings';
import { videosList } from '../e2e/mockMoodle';

const BASE = 'https://moodle.example.ac.il';
const parse = (html: string) => parseList(html, BASE);
const one = (name: string, length = '1:00:00', created = '05-01-2027 12:00:00', group = '') =>
  parse(videosList([[name, length, created, group]], 1, 1, 2))!.videos[0]!;
const list = (...videos: [string, string][]) =>
  toRecordings(videos.map(([name, length]) => one(name, length)));

test('a row: name, day, view, length, upload and link; padding rows and the owner are left out', () => {
  const page = parse(videosList([['Course (05-01-2027) - SHARED', '1:24:00', 'x']], 18, 2, 2))!;
  expect(page).toMatchObject({ total: 18, pages: 2 });
  expect(page.videos).toEqual([
    {
      name: 'Course (05-01-2027) - SHARED',
      day: israelTime(2027, 1, 5, 12),
      view: 'shared',
      group: '',
      length: 5040,
      created: undefined,
      url: `${BASE}/blocks/video/viewvideo.php?id=1&courseid=2&type=2`,
    },
  ]);
  expect(JSON.stringify(page)).not.toContain('OWNER');
});

test('a name without a date, or with an impossible one, has no day', () => {
  expect(one('Guide - active').day).toBeUndefined();
  expect(one('Course (31-02-2027) - shared').day).toBeUndefined();
  const [undated] = toRecordings([one('Course (31-02-2027) - shared')]);
  expect(undated!.at).toBe(israelTime(2027, 1, 5, 12, 0));
  expect(undated!.links[0]!.view).toBeUndefined();
});

test('a link anywhere else is no link', () => {
  const html = videosList([['x', '1:00', 'x']], 1, 1, 2);
  for (const href of ['https://evil.example/blocks/video/viewvideo.php?id=1', 'javascript:1', '/a'])
    expect(
      parse(html.replace(/\/blocks\/video\/viewvideo[^"]*/, href))!.videos[0]!.url,
    ).toBeUndefined();
  expect(parse(html.replace(/<a href="\/blocks.*?<\/a>/, ''))!.videos[0]!.url).toBeUndefined();
});

test('"no videos" is told from a changed page', () => {
  const empty = '<body id="page-blocks-video-videoslist"><p>x</p></body>';
  const none = { videos: [], pages: 1, filtered: false };
  expect(parse(empty)).toEqual(none);
  expect(parse(empty.replace('blocks', 'block'))).toEqual(none);
  expect(parse(empty.replace('<p>x</p>', '<h5 class="videoscnt">0</h5>'))).toEqual(none);
  const good = videosList([['x', '1:00', 'x']], 1, 1, 2);
  for (const changed of [
    '<body id="page-my-index"></body>',
    empty.replace('<p>x</p>', '<h5 class="videoscnt">3</h5>'),
    good.replace('cell c3', 'cell c9'),
    // The owner must never be read as another column.
    good.replace('data-sortby="length"', 'data-sortby="owner"'),
    good.replace(/<tbody>.*<\/tbody>/, '').replace(/<h5.*?<\/h5>/, ''),
  ])
    expect(parse(changed)).toBeUndefined();
});

test('a pair is one row with the screen first; anything unclear stays apart', () => {
  const day = 'C (05-01-2027)';
  expect(list([`${day} - active`, '1:00:00'], [`${day} - shared`, '1:00:00'])).toMatchObject([
    { links: [{ view: 'shared' }, { view: 'active' }] },
  ]);
  // Two pairs of the same length; two of the same view; three; another group.
  const both: [string, string][] = [
    [`${day} - shared`, '1:00:00'],
    [`${day} - active`, '1:00:00'],
  ];
  expect(list(...both, ...both)).toHaveLength(4);
  expect(list(both[0]!, both[0]!)).toHaveLength(2);
  expect(list(...both, both[0]!)).toHaveLength(3);
  expect(
    toRecordings([one(`${day} - shared`), one(`${day} - active`, '1:00:00', 'x', 'B')] as Video[]),
  ).toHaveLength(2);
});

test('newest day first, longest first on one day, rows without any date last', () => {
  const rows = toRecordings([
    one('no date', '1:00', 'x'),
    one('C (04-01-2027)', '2:00:00'),
    one('C (05-01-2027) - shared', '0:03:33'),
    one('C (05-01-2027) - shared', '1:00:00'),
    one('C (05-01-2026)', '3:00:00'),
  ]);
  expect(rows.map((r) => r.length)).toEqual([3600, 213, 7200, 10800, 60]);
});

afterEach(() => vi.unstubAllGlobals());

/** Moodle with a remembered search that hides everything. `clears`: emptying it works. */
function searching(clears: boolean) {
  let search = 'another course';
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const [{ methodname, args }] = JSON.parse(String(init.body));
      asked.push(`${methodname} ${args.courseid} ${'searchtext' in args}`);
      if (clears) search = '';
      return new Response(JSON.stringify([{ error: false, data: '' }]));
    }
    asked.push(new URL(url).searchParams.get('page')!);
    const box = `<input id="searchtext" value="${search}">`;
    return new Response(
      search
        ? `<body id="page-blocks-video-videoslist">${box}<h5 class="videoscnt">0 x</h5></body>`
        : videosList([['Course (05-01-2027) - shared', '1:24:00', 'x']], 1, 1, 2),
    );
  });
  return asked;
}

test('a search that Moodle remembered is emptied once, and the course is read again', async () => {
  await browser.storage.session.set({ session: { baseUrl: BASE, sesskey: 'k', userId: 7 } });
  const asked = searching(true);
  const { rows, problem } = await readCourse(BASE, 2, () => false);
  expect(asked).toEqual(['0', 'block_video_search_in_table 2 false', '0']);
  expect(rows).toHaveLength(1);
  expect(problem).toBeUndefined();
});

test('a search that stays on is never "no recordings"', async () => {
  await browser.storage.session.set({ session: { baseUrl: BASE, sesskey: 'k', userId: 7 } });
  const asked = searching(false);
  expect(await readCourse(BASE, 2, () => false)).toEqual({ rows: [], problem: 'partial' });
  expect(asked).toHaveLength(3);
});
