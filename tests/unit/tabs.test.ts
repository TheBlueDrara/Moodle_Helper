import { describe, expect, test } from 'vitest';
import type { Row } from '../../lib/moodle/changes';
import type { Item } from '../../lib/moodle/items';
import type { Activity, Tracker } from '../../lib/moodle/tracker';
import type { PackFile } from '../../lib/pack';
import {
  buildTabs,
  recentFiles,
  comparePosts,
  eventToday,
  datedPost,
  filterByDate,
  dateEnds,
  type Dated,
  type DateRange,
  type Direction,
  savedState,
  splitPosts,
  testsView,
  type Input,
  type Post,
  type FileEntry,
} from '../../lib/tabs';
import type { Exam, Lesson } from '../../lib/yedion/schedule';
import type { Test } from '../../lib/yedion/yedion';
import type { Score } from '../../lib/yedion/score';

const BASE = 'https://moodle.example.ac.il';
const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2027-01-10T12:00:00+02:00');
const PAST = NOW - 2 * DAY;
const AHEAD = NOW + 2 * DAY;

type Course = Tracker['courses'][number];
const course = (id: number, name: string, more: Partial<Course> = {}): Course => ({
  id,
  name,
  activities: [],
  posts: [],
  ...more,
});
const address = (module: string, id: number) => `${BASE}/mod/${module}/view.php?id=${id}`;
const act = (id: number, more: Partial<Activity> = {}): Activity => ({
  id,
  kind: 'assign',
  title: `פריט ${id}`,
  url: address(more.kind ?? 'assign', id),
  ...more,
});
const item = (id: number, more: Partial<Item> = {}): Item => ({
  id: id + 9000,
  kind: 'homework',
  title: `פריט ${id}`,
  course: { id: 1, name: 'אלגברה' },
  at: AHEAD,
  durationMs: 0,
  actionable: true,
  url: address('assign', id),
  ...more,
});
const build = (input: Partial<Input>) =>
  buildTabs({ baseUrl: BASE, news: [], known: [], ...input }, NOW);
const read = <T>(items: T[]) => ({ items, readAt: NOW });
const info = (test: Partial<Test> & { key: string }): Test => ({
  course: '100 אלגברה',
  lecturer: '',
  name: 'בוחן',
  sitting: '',
  appealBy: '',
  grade: 'טרם',
  solution: false,
  notebook: false,
  ...test,
});

const taskKeys = (tabs: ReturnType<typeof build>) =>
  Object.fromEntries(
    (['late', 'open', 'closed', 'submitted', 'other'] as const).map((group) => [
      group,
      tabs.tasks.blocks.flatMap((b) => b[group].map((t) => t.key)),
    ]),
  );

test('every row of the table', () => {
  const open = { status: 'טרם הוגש' };
  const activities = [
    act(1, { kind: 'quiz', grade: '80', due: PAST }),
    act(2, { grade: '90', status: 'טרם הוגש', due: PAST }),
    act(3, { ...open, due: AHEAD }),
    act(4, open),
    act(5, { ...open, due: PAST }),
    act(6, { ...open, due: PAST }),
    act(7, { ...open, due: PAST }),
    act(8, { status: 'הוגש למתן ציון', due: PAST }),
    act(9, { kind: 'quiz', finished: true, due: AHEAD }),
    act(10, { kind: 'quiz', due: PAST }),
    act(11),
  ];
  const items = [
    item(5),
    item(6, { at: PAST, actionable: false }),
    item(20, { url: address('lesson', 20) }),
    item(21, { kind: 'meeting', url: address('zoom', 21), at: NOW + HOUR, durationMs: HOUR }),
  ];
  const tabs = build({ courses: [course(1, 'אלגברה', { activities })], items });
  expect(taskKeys(tabs)).toEqual({
    late: ['mod-5'],
    open: ['mod-3', 'mod-20', 'mod-4'],
    closed: ['mod-6', 'mod-7'],
    submitted: ['mod-8'],
    other: ['mod-9', 'mod-10', 'mod-11'],
  });
  expect(tabs.tasks.blocks[0]!.late[0]!.accepted).toBe(true);
  expect(tabs.tests.blocks[0]!.tests.shown.map((r) => r.key)).toEqual(['mod-1']);
  expect(tabs.tests.blocks[0]!.tasks.shown.map((r) => r.key)).toEqual(['mod-2']);
  expect(tabs.week.blocks[0]!.lessons).toMatchObject([{ key: 'zoom-9021', zoom: true }]);

  // Without the list, we don't know whether late work is still accepted.
  const unknown = build({ courses: [course(1, 'אלגברה', { activities })] });
  expect(taskKeys(unknown).late).toEqual(['mod-5', 'mod-6', 'mod-7']);
  expect(unknown.tasks.blocks[0]!.late[0]!.accepted).toBeUndefined();
  expect(unknown.line.late).toBe(3);
});

test('two events of one activity make one row, at the nearest date ahead', () => {
  const quiz = { url: address('quiz', 30) };
  const items = [
    item(30, { ...quiz, id: 1, at: PAST }),
    item(30, { ...quiz, id: 2, at: NOW + 5 * DAY }),
    item(30, { ...quiz, id: 3, at: AHEAD }),
  ];
  expect(build({ items }).tasks.blocks[0]!.open).toMatchObject([{ key: 'mod-30', due: AHEAD }]);
});

test('every activity appears exactly once', () => {
  const statuses = [undefined, 'טרם הוגש', 'הוגש למתן ציון', 'טיוטה (לא הוגש)', 'Graded'];
  const activities: Activity[] = [];
  const items: Item[] = [];
  let id = 0;
  for (const kind of ['assign', 'quiz'] as const) {
    for (const status of statuses) {
      for (const grade of [undefined, '80']) {
        for (const due of [undefined, PAST, AHEAD]) {
          for (const finished of [undefined, true as const]) {
            for (const listed of [undefined, true, false]) {
              activities.push(act(++id, { kind, status, grade, due, finished }));
              if (listed === undefined) continue;
              const url = address(kind, id);
              items.push(item(id, { url, actionable: listed, at: due ?? AHEAD }));
            }
          }
        }
      }
    }
  }
  const courses = [course(1, 'אלגברה', { activities })];
  for (const list of [{ items }, { items, listFailed: true }, {}]) {
    const tabs = build({ courses, ...list });
    const keys = [
      ...Object.values(taskKeys(tabs)).flat(),
      ...tabs.tests.blocks.flatMap((b) =>
        [b.tests, b.tasks].flatMap((g) => [...g.shown, ...g.rest].map((r) => r.key)),
      ),
    ];
    expect(keys.sort()).toEqual(activities.map((a) => `mod-${a.id}`).sort());
  }
});

test('the counts add up to the marked items', () => {
  const activities = [
    act(1, { grade: '80', due: AHEAD }),
    act(2, { status: 'טרם הוגש', due: AHEAD }),
  ];
  const mine = course(1, 'אלגברה', {
    activities,
    posts: [{ id: 50, title: 'ציוני בוחן', at: PAST }],
  });
  const row = { course: mine, url: `${BASE}/x`, title: 'כותרת' };
  const news: Row[] = [
    // Moved deadline of graded work, with and without its grade: one mark.
    { ...row, key: 'due-1', kind: 'deadline', was: PAST, now: AHEAD },
    { ...row, key: 'grade-1', kind: 'grade', grade: '80' },
    { ...row, key: 'due-2', kind: 'deadline', was: PAST, now: AHEAD },
    { ...row, key: 'post-50', kind: 'post' },
    { course: mine, url: address('forum', 60), key: 'post-60', kind: 'post' },
    { ...row, key: 'post-70', kind: 'post' },
    { ...row, key: 'file-80', kind: 'file' },
    { ...row, key: 'file-81', kind: 'file' },
    // A new file of an assignment marks the assignment, not a second entry.
    { ...row, key: 'file-2', kind: 'file' },
  ];
  const files = [
    {
      id: 1,
      name: 'אלגברה',
      items: [
        {
          id: 80,
          name: 'מצגת',
          module: 'resource',
          section: 'שבוע 1',
          url: address('resource', 80),
        },
        { id: 2, name: 'מטלה', module: 'assign', url: address('assign', 2) },
      ],
    },
  ];
  const tabs = build({ courses: [mine], news, files });
  expect([tabs.tasks.count, tabs.posts.count, tabs.tests.count, tabs.files.count]).toEqual([
    1, 3, 1, 2,
  ]);
  expect(tabs.tasks.blocks[0]!.open[0]).toMatchObject({ isNew: true, moved: { was: PAST } });
  expect(tabs.posts.blocks[0]!.posts.find((p) => p.key === 'board-60')).toMatchObject({
    title: undefined,
    url: address('forum', 60),
    isNew: true,
  });
  expect(tabs.files.blocks[0]!.fresh.map((f) => f.key)).toEqual(['file-80', 'file-81']);
  expect(tabs.files.blocks[0]!.sections.map((s) => [s.name, s.files.length])).toEqual([
    ['שבוע 1', 1],
    [undefined, 1],
  ]);
});

test('each source alone, neither, and a course that failed', () => {
  const activities = [act(1, { status: 'טרם הוגש', due: AHEAD })];
  const courses = [course(1, 'אלגברה', { activities })];
  expect(taskKeys(build({ courses })).open).toEqual(['mod-1']);
  expect(build({ items: [item(2)] }).tasks.blocks).toMatchObject([
    { name: 'אלגברה', course: { id: 1 }, open: [{ key: 'mod-2' }] },
  ]);
  const nothing = build({});
  expect([nothing.tasks, nothing.posts, nothing.tests, nothing.files, nothing.week]).toMatchObject(
    Array(5).fill({ blocks: [], empty: [], count: 0 }),
  );
  expect(nothing.line).toEqual({ late: 0, lateOwn: 0 });

  const failed = course(1, 'אלגברה', { failed: true, posts: undefined, postsFailed: true });
  const tabs = build({ courses: [failed], items: [item(2)] });
  expect(tabs.tasks.blocks).toMatchObject([{ failed: true, open: [{ key: 'mod-2' }] }]);
});

test('a lesson, exam and test without a course: one block per name', () => {
  const lesson = (title: string, start: number): Lesson => ({
    title,
    start,
    end: start + HOUR,
    room: '',
  });
  const exam: Exam = {
    course: '7 פיזיקה',
    start: AHEAD,
    timed: false,
    type: '',
    sitting: '',
    room: '',
  };
  const tabs = build({
    courses: [course(1, 'אלגברה', { fullName: '2027 א אלגברה דנה לוי' })],
    known: ['פיזיקה', 'אלגברה'],
    lessons: read([
      lesson("תר' פיזיקה גב' כהן", AHEAD),
      lesson('7 פיזיקה ד"ר לוי', AHEAD + DAY),
      lesson('אלגברה מר לוי', AHEAD),
    ]),
    exams: read([exam]),
    tests: { tests: [info({ key: 'a', course: '7 פיזיקה' }), info({ key: 'b' })], readAt: NOW },
  });
  expect(tabs.week.blocks.map((b) => [b.name, !!b.course, b.lessons.length])).toEqual([
    ['פיזיקה', false, 2],
    ['אלגברה', true, 1],
  ]);
  // Unmatched courses come last, even with the next exam.
  expect(tabs.tests.blocks.map((b) => [b.name, !!b.course, b.exams.length])).toEqual([
    ['אלגברה', true, 0],
    ['פיזיקה', false, 1],
  ]);
  expect(tabs.line.exam).toMatchObject({ name: 'פיזיקה', entry: { exam } });
});

test('which posts stay in sight', () => {
  const post = (key: string, more: Partial<Post> = {}): Post => ({
    key,
    url: '',
    isNew: false,
    topic: 'general',
    ...more,
  });
  const keys = (posts: Post[]) => splitPosts(posts, NOW).visible.map((p) => p.key);
  const old = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => post(k));
  expect(keys(old)).toEqual(['a', 'b', 'c']);
  expect(splitPosts(old, NOW).older).toHaveLength(3);
  expect(keys([...old, post('n', { isNew: true })])).toEqual(['a', 'b', 'c', 'n']);
  expect(keys(old.map((p) => ({ ...p, isNew: true })))).toEqual(['a', 'b', 'c', 'd', 'e']);
  const marathons = [
    post('today', { marathon: { date: NOW - 12 * HOUR } }),
    post('over', { marathon: { date: PAST } }),
    post('undated', { marathon: {} }),
  ];
  expect(keys([...old, ...marathons])).toEqual(['a', 'b', 'c', 'today']);
});

test('posts carry topic and marathon date; newest course first', () => {
  const posts = [{ id: 2, title: 'מרתון 20/1', at: PAST }];
  const tabs = build({
    courses: [
      course(1, 'אלגברה', { posts: [{ id: 1, title: 'ברוכים הבאים', at: PAST - DAY }] }),
      course(2, 'לוגיקה', { posts }),
    ],
  });
  expect(tabs.posts.blocks.map((b) => b.name)).toEqual(['לוגיקה', 'אלגברה']);
  expect(tabs.posts.blocks[0]!.posts[0]).toMatchObject({
    topic: 'review',
    url: `${BASE}/mod/forum/discuss.php?d=2`,
    marathon: { date: Date.parse('2027-01-20T00:00:00+02:00') },
  });
});

test('three results per group, plus new ones and open appeals', () => {
  const tests = [
    info({ key: 'a', grade: '90' }),
    info({ key: 'b', grade: '90' }),
    info({ key: 'c', grade: '90' }),
    info({ key: 'no-date' }),
    info({ key: 'over', appealBy: '09/01/2027' }),
    info({ key: 'today', appealBy: '10/01/2027' }),
    info({ key: 'unreadable', appealBy: 'בקרוב' }),
  ];
  const activities = [1, 2, 3, 4, 5].map((id) =>
    act(id, { grade: '80', due: PAST - (5 - id) * DAY }),
  );
  const mine = course(1, 'אלגברה', { activities });
  // The oldest grade is the new one.
  const news: Row[] = [
    { course: mine, url: '', title: '', key: 'grade-1', kind: 'grade', grade: '80' },
  ];
  const block = build({ courses: [mine], tests: { tests, readAt: NOW }, news }).tests.blocks[0]!;
  const keys = (list: { key: string }[]) => list.map((r) => r.key);
  expect(keys(block.tests.shown)).toEqual(['a', 'b', 'c', 'today', 'unreadable']);
  expect(keys(block.tests.rest)).toEqual(['no-date', 'over']);
  expect(keys(block.tasks.shown)).toEqual(['mod-5', 'mod-4', 'mod-3', 'mod-1']);
  expect(keys(block.tasks.rest)).toEqual(['mod-2']);
});

test('only checked courses are said to have nothing', () => {
  const courses = [
    course(1, 'אלגברה'),
    course(2, 'לוגיקה', { failed: true, posts: undefined, postsFailed: true }),
    course(3, 'כלכלה', { posts: undefined }),
    course(4, 'משפטים', { postsFailed: true }),
  ];
  const files = [
    { id: 1, name: 'אלגברה', items: [] },
    { id: 2, name: 'לוגיקה', items: [] },
    { id: 3, name: 'כלכלה', items: [], failed: true as const },
  ];
  const all = { courses, files, lessons: read<Lesson>([]), exams: read<Exam>([]) };
  const names = (tab: { empty: { name: string }[] }) => tab.empty.map((c) => c.name);
  const tabs = build({ ...all, tests: { tests: [], readAt: NOW } });
  expect(names(tabs.tasks)).toEqual(['אלגברה', 'כלכלה', 'משפטים']);
  expect(names(tabs.posts)).toEqual(['אלגברה']);
  expect(names(tabs.files)).toEqual(['אלגברה']);
  expect(names(tabs.tests)).toEqual(['אלגברה', 'כלכלה', 'משפטים']);
  expect(names(tabs.week)).toHaveLength(4);

  // מידע-נט not read, unreadable, or with only lessons that are over.
  const unread = build({ courses, exams: read<Exam>([]) });
  expect([names(unread.tests), names(unread.week)]).toEqual([[], []]);
  const over = { title: 'אלגברה', start: PAST, end: PAST + HOUR, room: '' };
  for (const lessons of [read([over]), { ...read<Lesson>([]), unreadable: true as const }]) {
    expect(names(build({ courses, lessons }).week)).toEqual([]);
  }
});

test('days of the week', () => {
  const lesson = (start: number, title = 'אלגברה'): Lesson => ({
    title,
    start,
    end: start + HOUR,
    room: '',
  });
  const running = lesson(NOW - HOUR / 2);
  const midnight = Date.parse('2027-01-11T00:00:00+02:00');
  const lessons = [
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => lesson(AHEAD + d * DAY)),
    lesson(AHEAD + HOUR * 3),
    lesson(midnight - HOUR, 'לוגיקה'),
    lesson(midnight, 'לוגיקה'),
    lesson(NOW - 2 * HOUR),
    running,
  ];
  const tabs = build({
    courses: [course(1, 'אלגברה'), course(2, 'לוגיקה')],
    lessons: read(lessons),
  });
  const [algebra, logic] = tabs.week.blocks;
  expect(tabs.week.days).toHaveLength(7);
  expect(tabs.line.lesson!.entry).toMatchObject({ start: running.start, running: true });
  expect(logic!.lessons[1]!.day - logic!.lessons[0]!.day).toBe(1);
  // Today, tomorrow (only the other course), then five days of this one.
  expect(algebra!.lessons).toHaveLength(7);
  expect(algebra!.lessons[1]!.day).toBe(algebra!.lessons[2]!.day);
  expect(algebra!.later).toHaveLength(4);
});

test('the columns are the coming week, across a change of clocks', () => {
  const at = (day: string, time = '10:00') => Date.parse(`2027-03-${day}T${time}:00+03:00`);
  const lesson = (title: string, start: number): Lesson => ({
    title,
    start,
    end: start + HOUR,
    room: '',
  });
  // Israel moves its clocks forward on 26 March 2027.
  const now = Date.parse('2027-03-24T23:30:00+02:00');
  const week = (lessons: Lesson[]) =>
    buildTabs(
      {
        baseUrl: BASE,
        news: [],
        known: [],
        courses: [course(1, 'אלגברה'), course(2, 'לוגיקה')],
        lessons: { items: lessons, readAt: now },
      },
      now,
    ).week;
  // 30 March is day 6, and 31 March at half past midnight is day 7, under 7 days of milliseconds.
  const full = week([
    lesson('אלגברה', at('30', '23:00')),
    lesson('לוגיקה', at('31', '00:00') + HOUR / 2),
  ]);
  expect(full.days).toHaveLength(1);
  expect(full.blocks.map((b) => [b.lessons.length, b.later.length])).toEqual([
    [1, 0],
    [0, 1],
  ]);
  // An empty week: the next days that have a lesson.
  const empty = week([lesson('אלגברה', at('31')), lesson('אלגברה', at('31') + 20 * DAY)]);
  expect(empty.days).toHaveLength(2);
  expect(empty.blocks[0]!.later).toEqual([]);
});

test('a coming exam and its test row are one entry', () => {
  const exam = (sitting: string, start: number): Exam => ({
    course: '100 אלגברה',
    start,
    timed: true,
    type: 'מבחן סופי',
    sitting,
    room: '',
  });
  const row = (sitting: string, more: Partial<Test> = {}) =>
    info({ key: sitting, name: 'מבחן סופי ', course: '999 אלגברה', sitting, ...more });
  const shown = (exams: Exam[], tests: Test[]) => {
    const block = build({ exams: read(exams), tests: { tests, readAt: NOW } }).tests.blocks[0]!;
    return [block.exams.map((e) => e.test?.key), block.tests.shown.map((r) => r.key)];
  };
  const both = [exam('1', AHEAD), exam('2', AHEAD + DAY)];
  expect(shown(both, [row('1')])).toEqual([[undefined, undefined], []]);
  for (const more of [{ grade: '90' }, { solution: true }, { notebook: true }]) {
    expect(shown(both, [row('1', more)])).toEqual([['1', undefined], []]);
  }
  // The exam's day is over: only the test row is left.
  expect(shown([exam('1', PAST), both[1]!], [row('1')])).toEqual([[undefined], ['1']]);
});

test('a meeting during a lesson of its course is that lesson’s link', () => {
  const at = (hours: number) => NOW + DAY + hours * HOUR;
  const lesson = (title: string, from: number): Lesson => ({
    title,
    room: '101',
    start: at(from),
    end: at(from + 1),
  });
  const meeting = (id: number, from: number, hours: number) =>
    item(id, {
      kind: 'meeting',
      url: address('zoom', id),
      at: at(from),
      durationMs: hours * HOUR,
    });
  const tabs = build({
    courses: [course(1, 'אלגברה'), course(2, 'לוגיקה')],
    lessons: read([lesson('אלגברה', 0), lesson('אלגברה', 1), lesson('לוגיקה', 5)]),
    items: [meeting(5, 0.5, 1), meeting(6, 5, 0), meeting(7, 8, 1)],
  });
  const [algebra, logic] = tabs.week.blocks;
  const link = { url: address('zoom', 5), zoom: true, room: '101' };
  expect(algebra!.lessons).toMatchObject([
    { ...link, start: at(0), end: at(1) },
    { ...link, start: at(1) },
    // During another course's lesson: its own.
    { key: 'zoom-9006' },
    { key: 'zoom-9007', zoom: true },
  ]);
  expect(algebra!.lessons).toHaveLength(4);
  // Another course's lesson never takes it.
  expect(logic!.lessons.map((l) => l.zoom)).toEqual([undefined]);
  expect(algebra!.course).toEqual({ id: 1, name: 'אלגברה' });
});

test('an assignment that is really a test goes with the tests', () => {
  const titles = ['בוחן 1', 'המבחן המסכם', 'בחינה לדוגמה', 'מבדק', 'מבחנים לדוגמה', 'על הבוחן'];
  const activities = titles.map((title, i) => act(i + 1, { title, grade: '80' }));
  const block = build({ courses: [course(1, 'אלגברה', { activities })] }).tests.blocks[0]!;
  const keys = (group: { shown: { key: string }[]; rest: { key: string }[] }) =>
    [...group.shown, ...group.rest].map((r) => r.key).sort();
  expect(keys(block.tests)).toEqual(['mod-1', 'mod-2', 'mod-3', 'mod-4']);
  expect(keys(block.tasks)).toEqual(['mod-5', 'mod-6']);
});

test('course order: late work, the nearest deadline, only folds', () => {
  const open = (id: number, days: number) =>
    course(id, `קורס ${id}`, {
      activities: [act(id * 10, { status: 'טרם הוגש', due: NOW + days * DAY })],
    });
  const done = act(50, { status: 'הוגש למתן ציון', due: PAST });
  const courses = [
    course(5, 'קורס 5', { activities: [done] }),
    open(1, 4),
    open(2, 2),
    course(3, 'קורס 3', { activities: [act(30, { status: 'טרם הוגש' })] }),
    open(4, -1),
  ];
  expect(build({ courses }).tasks.blocks.map((b) => b.course!.id)).toEqual([4, 2, 1, 3, 5]);
});

test('a saved list is old only after its days, and past when nothing in it is ahead', () => {
  const read = (days: number) => ({ items: [1], readAt: NOW - days * DAY });
  expect(savedState(read(7), [1], 7, NOW)).toEqual({ past: false, old: false });
  expect(savedState(read(8), [1], 7, NOW)).toEqual({ past: false, old: true });
  expect(savedState(read(31), [1], 30, NOW)).toEqual({ past: false, old: true });
  expect(savedState(read(31), [], 30, NOW)).toEqual({ past: true, old: false });
  expect(savedState(undefined, [], 30, NOW)).toBeUndefined();
});

const star = (id: number, more: Partial<PackFile> = {}): PackFile => ({
  id,
  course: { id: 1, name: '2027 א אלגברה כהן דנה' },
  name: `שמור ${id}`,
  url: address('resource', id),
  added: NOW - DAY,
  ...more,
});
const listed = (ids: number[], more: object = {}) => [
  {
    id: 1,
    name: 'אלגברה',
    items: ids.map((id) => ({
      id,
      name: `קובץ ${id}`,
      module: 'resource',
      section: 'שבוע 1',
      url: address('resource', id),
    })),
    ...more,
  },
];
const news = (ids: number[]): Row[] =>
  ids.map((id) => ({
    kind: 'file',
    key: `file-${id}`,
    course: course(1, 'אלגברה'),
    title: `קובץ ${id}`,
    url: address('resource', id),
  }));

test('a new file in the pack shows once, is counted, and leaves the limit to the others', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  const tabs = build({
    courses: [course(1, 'אלגברה')],
    files: listed(ids),
    filesAt: NOW,
    pack: [star(7), star(2)],
    news: news(ids),
  });
  const block = tabs.files.blocks[0]!;
  expect(block.fresh.map((f) => f.id)).toEqual([1, 3, 4, 5, 6]);
  // In the order they were added, with the list's name and section, and still new.
  expect(block.pack).toMatchObject([
    { id: 7, name: 'קובץ 7', section: 'שבוע 1', isNew: true },
    { id: 2, isNew: true },
  ]);
  expect(tabs.files.count).toBe(7);
  expect(block.sections[0]!.files.filter((f) => f.packed).map((f) => f.id)).toEqual([2, 7]);
});

test('a course block does not move when a new file of it is starred', () => {
  const courses = [course(1, 'תורת המשחקים'), course(2, 'אלגברה')];
  const files = [
    { ...listed([1])[0]!, name: 'תורת המשחקים' },
    { id: 2, name: 'אלגברה', items: listed([2])[0]!.items },
  ];
  const order = (pack: PackFile[]) =>
    build({ courses, files, news: news([1]), pack }).files.blocks.map((b) => b.course!.id);
  expect(order([star(1)])).toEqual(order([]));
});

test('a file is gone only when its course list is newer than the star and did not fail', () => {
  const row = (input: Partial<Input>) =>
    build({ courses: [course(1, 'אלגברה')], pack: [star(9)], ...input }).files.blocks[0]!.pack[0]!;
  const gone = row({ files: listed([1]), filesAt: NOW });
  expect(gone).toMatchObject({ gone: true, name: 'שמור 9' });
  expect(gone.url).toBeUndefined();
  for (const input of [
    { files: listed([1]), filesAt: NOW - 2 * DAY },
    { files: listed([1], { failed: true }), filesAt: NOW },
    {},
  ]) {
    expect(row(input)).toMatchObject({
      name: 'שמור 9',
      url: `${address('resource', 9)}&redirect=1`,
    });
    expect(row(input).gone).toBeUndefined();
  }
});

test('a saved address of another site never becomes a link', () => {
  const pack = [star(9, { url: 'https://evil.example.com/x' }), star(8, { url: 'javascript:1' })];
  expect(build({ pack }).files.blocks[0]!.pack.map((r) => r.url)).toEqual([undefined, undefined]);
});

test('a course with only a pack keeps its block; one that is gone goes last', () => {
  const courses = [course(1, 'אלגברה'), course(2, 'לוגיקה')];
  const files = [...listed([]), { id: 2, name: 'לוגיקה', items: listed([5])[0]!.items }];
  const lost = star(3, { course: { id: 7, name: '2027 א אנטומיה כהן דנה' } });
  const tabs = build({
    courses,
    files,
    filesAt: NOW,
    pack: [lost, star(9)],
    known: ['אנטומיה'],
  });
  expect(tabs.files.blocks.map((b) => [b.name, !!b.courseGone, b.sections.length])).toEqual([
    ['אלגברה', false, 0],
    ['לוגיקה', false, 1],
    ['אנטומיה', true, 0],
  ]);
  expect(tabs.files.empty).toEqual([]);
  // Before anything loaded, nothing is said about the course.
  expect(build({ pack: [lost] }).files.blocks[0]!.courseGone).toBeUndefined();
});

test('a hidden file is flagged and not counted as new, unless it is in the pack', () => {
  const courses = [course(1, 'אלגברה'), course(2, 'תורת המשחקים')];
  const files = [...listed([1, 2]), { id: 2, name: 'תורת המשחקים', items: listed([3])[0]!.items }];
  const input = { courses, files, filesAt: NOW, pack: [star(2)], news: news([1, 2]) };
  const before = build(input).files;
  const { blocks, count, empty } = build({ ...input, hidden: [1, 2, 3, 99] }).files;
  const hidden = blocks.flatMap((b) => b.sections.flatMap((s) => s.files)).filter((f) => f.hidden);
  expect(hidden.map((f) => f.id).sort()).toEqual([1, 3]);
  expect([before.count, count]).toEqual([2, 1]);
  // Everything of a course hidden: it keeps its block and its place.
  expect(empty).toEqual([]);
  expect(blocks.map((b) => b.course!.id)).toEqual(before.blocks.map((b) => b.course!.id));
});

const message = (key: string, at: number, more: Partial<Post> = {}): Post => ({
  key,
  url: '',
  at,
  isNew: false,
  topic: 'general',
  ...more,
});

test('posts: events of today, then new ones, then newest; today is the whole day', () => {
  const late = Date.parse('2027-01-10T23:30:00+02:00');
  const posts = [
    message('newest', NOW),
    message('new', PAST, { isNew: true }),
    message('newer', AHEAD, { isNew: true }),
    message('old-today', PAST - DAY, { marathon: { date: NOW - 12 * HOUR } }),
    message('tomorrow', NOW - HOUR, { marathon: { date: NOW + DAY } }),
  ];
  expect([...posts].sort(comparePosts(NOW)).map((p) => p.key)).toEqual([
    'old-today',
    'newer',
    'new',
    'newest',
    'tomorrow',
  ]);
  expect(eventToday(posts[3]!, late)).toBe(true);
  expect(eventToday(posts[4]!, NOW)).toBe(false);
  // A caller may keep counting as new what was seen since.
  const held = (p: Post) => p.key === 'tomorrow';
  expect([...posts].sort(comparePosts(NOW, held))[1]!.key).toBe('tomorrow');
  const old = ['a', 'b', 'c', 'd'].map((key) => message(key, PAST));
  expect(splitPosts(old, NOW, (p) => p.key === 'd').older).toEqual([]);
});

test('posts: courses come in the same order', () => {
  const courses = [
    course(1, 'אלגברה', { posts: [{ id: 1, title: 'חדש יותר', at: NOW }] }),
    course(2, 'פיזיקה', { posts: [{ id: 2, title: 'מרתון 10/1/27', at: PAST }] }),
  ];
  expect(build({ courses }).posts.blocks.map((b) => b.name)).toEqual(['פיזיקה', 'אלגברה']);
});

test('tests filters: linked tests in both, exams soonest first, results newest first', () => {
  const exam = (name: string, start: number): Exam => ({
    course: name,
    type: 'מבחן',
    sitting: 'א',
    room: '',
    start,
    timed: true,
  });
  const graded = (id: number, due: number) => act(id, { grade: '80', due });
  const { blocks } = build({
    courses: [
      course(1, 'אלגברה', { activities: [graded(1, PAST - DAY)] }),
      course(2, 'פיזיקה', { activities: [graded(2, PAST)] }),
      course(3, 'כימיה'),
    ],
    exams: read([
      exam('999 מבוא', AHEAD),
      exam('כימיה', AHEAD + DAY),
      exam('אלגברה', AHEAD + 2 * DAY),
    ]),
    tests: {
      readAt: NOW,
      tests: [info({ key: 'linked', course: 'כימיה', name: 'מבחן', sitting: 'א', notebook: true })],
    },
  }).tests;
  const names = (view: 'grades' | 'exams') => testsView(blocks, view).map((b) => b.name);
  expect(names('exams')).toEqual(['מבוא', 'כימיה', 'אלגברה']);
  expect(testsView(blocks, 'exams').flatMap((b) => [...b.tests.shown, ...b.tasks.shown])).toEqual(
    [],
  );
  expect(names('grades')).toEqual(['פיזיקה', 'אלגברה', 'כימיה']);
  const chemistry = testsView(blocks, 'grades')[2]!;
  expect(chemistry.exams).toEqual([]);
  expect(chemistry.tests.shown.map((r) => r.key)).toEqual(['linked']);
  expect(testsView(blocks, 'all')).toBe(blocks);
});

test('grades order counts a newer quiz that is folded away', () => {
  const tests = ['a', 'b', 'c'].map((key) => info({ key, course: 'אלגברה', name: key }));
  const { blocks } = build({
    courses: [
      course(1, 'אלגברה', { activities: [act(1, { kind: 'quiz', grade: '80', due: NOW })] }),
      course(2, 'פיזיקה', { activities: [act(2, { grade: '80', due: PAST })] }),
    ],
    tests: { readAt: NOW, tests },
  }).tests;
  const [first, second] = testsView(blocks, 'grades');
  expect([first!.name, second!.name]).toEqual(['אלגברה', 'פיזיקה']);
  expect(first!.tests.rest.map((r) => r.key)).toEqual(['mod-1']);
});

test('grades order: a grade comes first, and a calculated score is not one', () => {
  const tests = [info({ key: 'a', appealBy: '31/01/2027', notebook: true })];
  const input: Partial<Input> = {
    courses: [
      course(1, 'אלגברה'),
      course(2, 'פיזיקה', { activities: [act(2, { grade: '80', due: PAST })] }),
    ],
    tests: { readAt: NOW, tests },
  };
  const names = (more: Partial<Input> = {}) =>
    testsView(build({ ...input, ...more }).tests.blocks, 'grades').map((b) => b.name);
  expect(names()).toEqual(['פיזיקה', 'אלגברה']);
  expect(names({ scores: { a: { total: 90 } as Score } })).toEqual(['פיזיקה', 'אלגברה']);
});

const file = (id: number, more: Partial<FileEntry> = {}): FileEntry => ({
  key: `file-${id}`,
  id,
  name: `קובץ ${id}`,
  url: address('resource', id),
  isNew: false,
  ...more,
});
const recent = (files: FileEntry[], now = NOW) => recentFiles(files, now).map((f) => f.id);

test('recent files: 14 calendar days in Israel', () => {
  // 23:30 and, 14 days on, 00:30 by Israel's clock.
  const seen = Date.parse('2027-01-10T23:30:00+02:00');
  const day = (n: number) => Date.parse(`2027-01-${10 + n}T00:30:00+02:00`);
  expect(recent([file(1, { seen })], day(14))).toEqual([1]);
  expect(recent([file(1, { seen })], day(15))).toEqual([]);
  // A file with no date is recent only while it is new.
  expect(recent([file(2), file(3, { isNew: true })])).toEqual([3]);
});

test('recent files: three, five when new, new ones first, then by date', () => {
  const dated = [1, 2, 3, 4].map((id) => file(id, { seen: NOW - (5 - id) * DAY }));
  expect(recent(dated)).toEqual([4, 3, 2]);
  const fresh = (ids: number[]) => ids.map((id) => file(id, { isNew: true }));
  expect(recent([...dated, ...fresh([5])])).toEqual([5, 4, 3]);
  expect(recent([...dated, ...fresh([5, 6, 7, 8])])).toEqual([5, 6, 7, 8, 4].slice(0, 4));
  expect(recent([...dated, ...fresh([5, 6, 7, 8, 9, 10])])).toEqual([5, 6, 7, 8, 9]);
  expect(
    recent([file(1, { isNew: true, packed: true }), file(2, { isNew: true, hidden: true })]),
  ).toEqual([]);
});

test('a listed file keeps its date, and appears once', () => {
  const items = [
    { id: 80, name: 'מצגת', module: 'resource', url: address('resource', 80), seen: 5 },
  ];
  const tabs = build({ files: [{ id: 1, name: 'אלגברה', items }] });
  const files = tabs.files.blocks[0]!.sections.flatMap((s) => s.files);
  expect(files).toMatchObject([{ id: 80, seen: 5 }]);
});

describe('messages by date', () => {
  const at = (iso: string) => Date.parse(iso);
  // 10 January 2027, noon in Israel.
  const now = at('2027-01-10T10:00:00Z');
  const post = (key: string, more: Partial<Post> = {}): Post => ({
    key,
    url: '',
    isNew: false,
    topic: 'general',
    ...more,
  });
  const days = (...back: number[]) =>
    back.map((n) => post(String(n), { at: now - n * 86_400_000 }));
  const run = (posts: Post[], choice: DateRange['choice'], from = '', to = '', when = now) =>
    filterByDate(posts, { choice, from, to }, when, 'back', datedPost(when));
  const shown = (...args: Parameters<typeof run>) => run(...args).shown.map((p) => p.key);

  test('the last days count today, and a month is over 30 days', () => {
    const posts = days(0, 2, 3, 6, 7, 13, 14, 30, 31);
    expect(shown(posts, '3')).toEqual(['0', '2']);
    expect(shown(posts, '7')).toEqual(['0', '2', '3', '6']);
    expect(shown(posts, '14')).toEqual(['0', '2', '3', '6', '7', '13']);
    expect(shown(posts, 'month')).toEqual(['31']);
    expect(shown(posts, 'all')).toHaveLength(posts.length);
    expect(run(posts, 'all').filtering).toBe(false);
    expect(run(posts, '7').why).toEqual([]);
  });

  test.each([
    ['spring', '2027-03-28T21:30:00Z', '2027-03-22T21:30:00Z', '2027-03-22T22:30:00Z'],
    ['autumn', '2027-11-02T22:30:00Z', '2027-10-27T20:30:00Z', '2027-10-27T21:30:00Z'],
  ])('days are Israel days over the %s clock change', (_, when, out, inside) => {
    const posts = [post('out', { at: at(out) }), post('in', { at: at(inside) })];
    expect(shown(posts, '7', '', '', at(when))).toEqual(['in']);
  });

  test('what still matters stays in the short ranges, and not in the others', () => {
    const old = now - 60 * 86_400_000;
    const posts = [
      post('new', { at: old, isNew: true }),
      post('today', { at: old, marathon: { date: now - 5 * 3_600_000 } }),
      post('ahead', { at: old, marathon: { date: now + 86_400_000 } }),
      post('over', { at: old, marathon: { date: now - 86_400_000 } }),
      post('undated'),
    ];
    expect(shown(posts, '3')).toEqual(['new', 'today', 'ahead', 'undated']);
    expect(run(posts, '3').why).toEqual([]);
    expect(shown(posts, 'month')).toEqual(['new', 'today', 'ahead', 'over']);
    for (const key of ['new', 'today', 'ahead', 'undated']) {
      const one = posts.filter((p) => p.key === key);
      expect(run(one, 'dates', '2027-01-09').why, key).not.toEqual([]);
    }
    expect(run([posts[3]!], 'dates', '2027-01-09').why).toEqual([]);
    // Over a month: a fresh new one is hidden, and the line says so.
    const fresh = post('fresh', { at: now, isNew: true });
    expect(run([fresh], 'month')).toMatchObject({ shown: [], why: ['whyNew'] });
  });

  test('specific dates: both ends included, either side open, swapped when reversed', () => {
    const posts = [
      post('a', { at: at('2027-01-01T22:30:00Z') }),
      post('b', { at: at('2027-01-04T21:30:00Z') }),
      post('c', { at: at('2027-01-05T22:30:00Z') }),
      post('undated'),
    ];
    expect(shown(posts, 'dates', '2027-01-02', '2027-01-04')).toEqual(['a', 'b']);
    expect(shown(posts, 'dates', '2027-01-04', '2027-01-02')).toEqual(['a', 'b']);
    expect(shown(posts, 'dates', '2027-01-03')).toEqual(['b', 'c']);
    expect(shown(posts, 'dates', '', '2027-01-02')).toEqual(['a']);
    expect(shown(posts, 'dates', '', '')).toHaveLength(4);
    expect(run(posts, 'dates').filtering).toBe(false);
    const ends = dateEnds({ choice: 'dates', from: '2027-01-04', to: '2027-01-02' });
    expect(ends[0]! < ends[1]!).toBe(true);
  });
});

describe('the date filter of the other tabs', () => {
  const at = (iso: string) => Date.parse(iso);
  // 10 January 2027, 23:30 in Israel: a day is a day, not 24 hours.
  const now = at('2027-01-10T21:30:00Z');
  /** An item `n` days from today, at half past midnight. */
  const day = (n: number) => at('2027-01-09T22:30:00Z') + n * 86_400_000;
  const items: Record<string, Dated> = {
    before: { at: day(-1) },
    today: { at: day(0) },
    three: { at: day(3) },
    four: { at: day(4) },
    far: { at: day(31) },
    month: { at: day(30) },
    ago: { at: day(-31) },
    none: {},
    fresh: { at: day(-31), isNew: true },
    late: { at: day(-2), keep: true, why: ['whyLate'] },
    file: { drop: true },
  };
  const run = (direction: Direction, choice: DateRange['choice'], from = '', to = '') =>
    filterByDate(Object.keys(items), { choice, from, to }, now, direction, (key) => items[key]!);

  test('ahead: today up to and including day N, with what still matters', () => {
    expect(run('ahead', '3').shown).toEqual(['today', 'three', 'none', 'fresh', 'late']);
    expect(run('ahead', 'month').shown).toEqual(['far']);
  });

  test('both ways count from today in each direction', () => {
    expect(run('both', '3').shown).toEqual(['before', 'today', 'three', 'none', 'fresh', 'late']);
    expect(run('both', 'month').shown).toEqual(['far', 'ago', 'fresh']);
  });

  test('back keeps what is ahead, as before', () => {
    expect(run('back', '3').shown).toEqual([
      'before',
      'today',
      'three',
      'four',
      'far',
      'month',
      'none',
      'fresh',
      'late',
    ]);
  });

  test('across a month, the dates are strict, and only what is there is named', () => {
    const result = run('ahead', 'dates', '2027-02-10', '2027-02-12');
    expect(result.shown).toEqual(['far']);
    expect(result.why).toEqual(['whyNew', 'whyUndated', 'whyLate']);
  });

  test('a dropped undated item is no warning by itself', () => {
    const only = filterByDate(['file'], { choice: '3', from: '', to: '' }, now, 'back', () => ({
      drop: true,
    }));
    expect(only).toMatchObject({ shown: [], why: [] });
  });
});
