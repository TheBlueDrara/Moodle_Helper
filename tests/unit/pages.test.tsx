import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App as Dashboard } from '../../entrypoints/dashboard/App';
import { Options } from '../../entrypoints/options/Options';
import { App } from '../../entrypoints/popup/App';
import { toItem } from '../../lib/moodle/items';
import { askText } from '../../lib/yedion/ask';
import timeline from '../fixtures/timesort-60d.json';
import { sheet, type Cell } from '../fixtures/xlsx';
import he from '../../public/_locales/he/messages.json';

const contains = vi.fn();
const request = vi.fn();
const sendMessage = vi.fn();
const removed = new Set<() => void>();
const event = (set = new Set<() => void>()) => ({
  addListener: (f: () => void) => set.add(f),
  removeListener: (f: () => void) => set.delete(f),
});

let root: HTMLElement;
beforeEach(() => {
  fakeBrowser.reset();
  removed.clear();
  contains.mockReset().mockResolvedValue(true);
  request.mockReset().mockResolvedValue(true);
  Object.assign(browser.permissions, {
    contains,
    request,
    onAdded: event(),
    onRemoved: event(removed),
  });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  sendMessage.mockReset().mockResolvedValue({ ok: false, error: 'NOT_LOGGED_IN' });
  Object.assign(browser.runtime, { sendMessage });
  if (root) render(null, root);
  location.hash = '';
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

const shows = (text: string) => vi.waitFor(() => expect(root.textContent).toContain(text));

test('popup asks for setup on first run', async () => {
  render(<App />, root);
  await shows(he.setupNeeded.message);
});

test('popup reacts when site access is revoked', async () => {
  await browser.storage.local.set({ baseUrl: 'https://moodle.colman.ac.il' });
  render(<App />, root);
  await shows(he.notLoggedIn.message);
  await vi.waitFor(() => expect(removed.size).toBe(1));
  contains.mockResolvedValue(false);
  removed.forEach((f) => f());
  await shows(he.accessMissing.message);
});

test('settings page saves the prefilled Colman address', async () => {
  render(<Options />, root);
  await shows(he.settingsTitle.message);
  expect(root.querySelector('input')!.value).toBe('https://moodle.colman.ac.il');
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await shows(he.accessGranted.message);
});

test('settings page explains a denied prompt', async () => {
  request.mockResolvedValue(false);
  render(<Options />, root);
  await shows(he.settingsTitle.message);
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await shows(he.accessDenied.message);
});

test('popup keeps showing saved homework when logged out', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const items = timeline[0]!.data.events.map((e) => toItem(e, baseUrl));
  const now = Date.parse('2027-01-19T18:41:43Z');
  vi.spyOn(Date, 'now').mockReturnValue(now);
  await browser.storage.local.set({ baseUrl, cache: { baseUrl, items, fetchedAt: now } });
  render(<App />, root);
  await shows(he.notLoggedIn.message);
  await shows(he.group_week.message);
  expect(root.querySelector('details li')).not.toBeNull();
  expect(root.querySelectorAll('section')).toHaveLength(3);
  vi.mocked(Date.now).mockRestore();
});

test('popup celebrates an empty list', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl });
  sendMessage.mockResolvedValue({ ok: true, cache: { baseUrl, items: [], fetchedAt: Date.now() } });
  render(<App />, root);
  await shows(he.noHomework.message);
});

test('popup links to Moodle pages, unread counts and courses', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl });
  const courses = [{ id: 101, name: 'קורס לדוגמה' }];
  sendMessage.mockResolvedValue({
    ok: true,
    cache: {
      baseUrl,
      items: [],
      fetchedAt: Date.now(),
      courses,
      unreadMessages: 0,
      unreadNotifications: 2,
    },
  });
  render(<App />, root);
  await shows('קורס לדוגמה');
  expect(root.querySelectorAll('nav a')).toHaveLength(5);
  expect([...root.querySelectorAll('.badge')].map((b) => b.textContent)).toEqual(['2']);
  const links = [...root.querySelectorAll('.courses a')].map((a) => a.getAttribute('href'));
  expect(links).toEqual([
    `${baseUrl}/course/view.php?id=101`,
    `${baseUrl}/mod/assign/index.php?id=101`,
  ]);
});

test('settings page turns reminders off', async () => {
  render(<Options />, root);
  await shows(he.remindersLabel.message);
  const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  await vi.waitFor(() => expect(box.disabled).toBe(false));
  expect(box.checked).toBe(true);
  box.click();
  await vi.waitFor(async () =>
    expect(await browser.storage.local.get('reminders')).toEqual({ reminders: false }),
  );
});

test('dashboard shows saved data together with the error', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const activities = [
    { id: 1, kind: 'quiz', title: 'בוחן לדוגמה', url: `${baseUrl}/x`, grade: '8', max: '10' },
    { id: 2, kind: 'assign', title: 'מטלה', url: `${baseUrl}/y`, grade: '7', max: null },
  ];
  const courses = [
    { id: 1, name: 'קורס לדוגמה', activities },
    { id: 2, name: 'קורס שנכשל', activities: [], failed: true },
    { id: 3, name: 'קורס ריק', activities: [] },
  ];
  await browser.storage.local.set({ baseUrl, tracker: { baseUrl, fetchedAt: 1, courses } });
  // Without the מידע-נט connection, which the Moodle side must not need.
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  render(<Dashboard />, root);
  await shows(he.notLoggedIn.message);
  await shows('בוחן לדוגמה');
  expect(sendMessage).toHaveBeenCalledWith('tracker');
  expect(root.textContent).toContain(he.savedData.message);
  expect(root.querySelectorAll('th')).toHaveLength(4);
  expect([...root.querySelectorAll('tbody td')].map((td) => td.textContent)).toEqual([
    `בוחן לדוגמה${he.type_quiz.message}`,
    '—',
    he.statusGraded.message,
    '8 / 10',
    `מטלה${he.type_assign.message}`,
    '—',
    he.statusGraded.message,
    '7',
  ]);
  expect(root.querySelector('tbody bdi[dir]')!.getAttribute('dir')).toBe('ltr');
  expect(root.textContent).toContain(he.courseFailed.message);
  // Every course is listed, the empty and the failed one too.
  expect(root.querySelector('.course-list h2')!.textContent).toBe(`${he.myCourses.message} (3)`);
  const rows = [...root.querySelectorAll('.course-list details')];
  expect(rows.map((r) => r.querySelector('h3')!.textContent)).toEqual([
    'קורס שנכשל',
    'קורס לדוגמה',
    'קורס ריק',
  ]);
  expect(rows.map((r) => (r as HTMLDetailsElement).open)).toEqual([false, false, false]);
  expect(rows[0]!.querySelector('.course-info')!.textContent).toBe(he.courseNotLoaded.message);
  expect(rows[2]!.querySelector('.course-info')!.textContent).toContain(he.courseEmpty.message);
  expect(rows[2]!.querySelector('.course-head a')!.getAttribute('href')).toBe(
    `${baseUrl}/course/view.php?id=3`,
  );
  expect(root.querySelector('summary a, summary button')).toBeNull();
});

const dashboard = async (tests?: object) => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl, ...(tests && { tests }) });
  render(<Dashboard />, root);
};
const link = () => root.querySelector('.tests a')?.getAttribute('href');

test('dashboard offers to connect מידע-נט', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await dashboard();
  await shows(he.testsConnectHint.message);
  expect(root.textContent).not.toContain(he.averageHint.message);
  root.querySelector<HTMLButtonElement>('.tests button')!.click();
  expect(request).toHaveBeenCalledWith({ origins: ['https://wwwi.colman.ac.il/*'] });
});

test('dashboard explains where the tests page is', async () => {
  await dashboard();
  await shows(he.testsOpenHint.message);
  expect(link()).toBe('https://wwwi.colman.ac.il/yedion/login.aspx');
});

test('dashboard lists saved tests with only the files that exist', async () => {
  const test = { lecturer: '', sitting: '', appealBy: '', solution: false };
  await dashboard({
    readAt: 1,
    unreadable: true,
    tests: [
      { ...test, key: 'a', course: 'קורס א', name: 'מבחן', grade: '88', notebook: true },
      { ...test, key: 'b', course: 'קורס ב', name: 'מבחן', grade: 'טרם', notebook: false },
    ],
  });
  await shows('קורס א');
  await shows(he.testsUnreadable.message);
  await shows(he.testsReadAt.message);
  const files = [...root.querySelectorAll('.tests td.files')].map((td) => td.textContent);
  expect(files).toEqual([he.fileNotebook.message, '—']);
});

const posts = () => root.querySelector('.grade-posts')!.textContent;
const notChecked = he.gradePostsNotChecked.message;
const course = (id: number, extra: object) => ({
  id,
  name: `קורס ${id}`,
  activities: [],
  ...extra,
});
const post = (id: number, at?: number) => ({ id, title: `ציון ${id}`, at });

async function withCourses(courses: object[], loading = false) {
  const baseUrl = 'https://moodle.example.ac.il';
  const tracker = { baseUrl, fetchedAt: 1, courses };
  await browser.storage.local.set({ baseUrl, tracker });
  if (loading) sendMessage.mockReturnValue(new Promise(() => {}));
  else sendMessage.mockResolvedValue({ ok: true, tracker });
  render(<Dashboard />, root);
  await shows(he.gradePosts.message);
}

test('grade posts: newest first, unknown dates last, linked by ID', async () => {
  await withCourses([
    course(1, { gradePosts: [post(5), post(6, 1000)] }),
    course(2, { gradePosts: [post(7, 2000)] }),
  ]);
  await vi.waitFor(() => expect(root.querySelectorAll('.grade-posts > ul li')).toHaveLength(3));
  const hrefs = [...root.querySelectorAll('.grade-posts > ul li a')].map((a) =>
    a.getAttribute('href'),
  );
  expect(hrefs).toEqual(
    [7, 6, 5].map((id) => `https://moodle.example.ac.il/mod/forum/discuss.php?d=${id}`),
  );
  expect(posts()).toContain(he.dateUnknown.message);
  expect(root.querySelector('.grade-posts .notice')).toBeNull();
});

test('grade posts: empty only when every course was checked', async () => {
  await withCourses([course(1, { gradePosts: [] })]);
  await vi.waitFor(() => expect(posts()).toContain(he.noGradePosts.message));
});

test('grade posts: some courses not checked, saved rows stay', async () => {
  await withCourses([
    course(1, { gradePosts: [] }),
    course(2, { gradePosts: [post(5)], gradePostsFailed: true }),
    course(3, {}),
  ]);
  await vi.waitFor(() => expect(posts()).toContain(notChecked));
  expect(posts()).toContain(he.savedData.message);
  expect(posts()).toContain('ציון 5');
  expect(posts()).not.toContain(he.noGradePosts.message);
  const links = [...root.querySelectorAll('.grade-posts .notice a')];
  expect(links.map((a) => a.textContent)).toEqual(['קורס 2', 'קורס 3']);
  expect(links.map((a) => a.getAttribute('href'))).toEqual(
    [2, 3].map((id) => `https://moodle.example.ac.il/course/view.php?id=${id}`),
  );
});

test('grade posts: data saved without the field counts as not checked', async () => {
  await withCourses([course(1, {})]);
  await vi.waitFor(() => expect(posts()).toContain(he.gradePostsAllFailed.message));
  expect(posts()).not.toContain(he.savedData.message);
});

test('grade posts: loading, not "not checked", during the first load', async () => {
  await withCourses([course(1, {})], true);
  await vi.waitFor(() => expect(posts()).toContain(he.loading.message));
  expect(posts()).not.toContain(he.gradePostsAllFailed.message);
});

test('grade posts: logged out with nothing saved', async () => {
  await dashboard();
  await vi.waitFor(() => expect(posts()).toContain(he.gradePostsAllFailed.message));
});

const unit = { lecturer: '', sitting: '', appealBy: '', notebook: false, solution: true };
const graded = (grade: string, extra: object = {}) => ({
  readAt: 1,
  tests: [{ ...unit, key: 'a', course: '900002 קורס', name: 'מבחן', grade, ...extra }],
});
const element = <T extends Element = HTMLElement>(selector: string) =>
  vi.waitFor(() => {
    const found = root.querySelector<T>(selector);
    expect(found).not.toBeNull();
    return found!;
  });
const focused = (selector: string) =>
  vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector(selector) ?? false));

const answers = (course: string, ...rows: Cell[][]) =>
  new Blob([sheet([[course], ['שאלון', 'Qst 1', 'Qst 2', 'Qst 3', 'Correct'], ...rows])]);
const good = answers('900002', [72, '1', '2', '3', 2]);

async function calculate(number: string, file: Blob) {
  const numberInput = await element<HTMLInputElement>('.score-form input[inputmode]');
  numberInput.value = number;
  const input = root.querySelector('.score-form input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  root.querySelector('.score-form form')!.dispatchEvent(new Event('submit', { cancelable: true }));
}

test('score: form opens with focus, and Cancel and Escape give it back', async () => {
  await dashboard(graded('טרם'));
  const open = await element<HTMLButtonElement>('.calc button');
  for (const close of [
    () => root.querySelector<HTMLButtonElement>('.score-form button[type=button]')!.click(),
    () =>
      root
        .querySelector('.score-form form')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  ]) {
    open.click();
    await focused('.score-form input[inputmode]');
    expect(open.getAttribute('aria-expanded')).toBe('true');
    close();
    await vi.waitFor(() => expect(root.querySelector('.score-form')).toBeNull());
    await focused('.calc button');
  }
});

test.each([
  ['scoreNotInFile', 'input[inputmode]', '5', good],
  [
    'scoreDuplicate',
    'input[inputmode]',
    '72',
    answers('900002', [72, '1', '2', '3', 2], [72, '1', '2', '3', 1]),
  ],
  ['scoreWrongCourse', 'input[type=file]', '72', answers('111111', [72, '1', '2', '3', 2])],
  ['scoreUnreadable', 'input[type=file]', '72', new Blob(['text'])],
] as const)('score: %s', async (key, input, number, file) => {
  await dashboard(graded('טרם'));
  (await element<HTMLButtonElement>('.calc button')).click();
  await calculate(number, file);
  await shows(he[key].message);
  await focused(`.score-form ${input}`);
  const field = root.querySelector(`.score-form ${input}`)!;
  await vi.waitFor(() => expect(field.getAttribute('aria-describedby')).toBe('score-error'));
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(root.querySelector<HTMLInputElement>('.score-form input[inputmode]')!.value).toBe(number);
  expect(await browser.storage.local.get('scores')).toEqual({});
});

test('score: result is shown, saved and removed', async () => {
  await dashboard(graded('טרם'));
  (await element<HTMLButtonElement>('.calc button')).click();
  await calculate('072', good);
  await shows(he.scoreUnofficial.message);
  expect(root.querySelector('.calc .label')!.textContent).toBe(
    `${he.scoreCalculated.message} 66.7`,
  );
  expect(root.querySelector('.calc bdi[dir=ltr]')!.textContent).toBe('2 / 3');
  expect(root.querySelector('.score')).toBeNull();
  await focused('.calc .label');
  expect(await browser.storage.local.get('scores')).toEqual({
    scores: { a: { correct: 2, total: 3 } },
  });
  root.querySelector<HTMLButtonElement>('.calc button')!.click();
  await focused('.calc button[aria-expanded]');
  expect(await browser.storage.local.get('scores')).toEqual({ scores: {} });
});

test.each([
  ['an official grade', graded('88')],
  ['no solution file', graded('טרם', { solution: false })],
])('score: nothing to show with %s', async (_, tests) => {
  await browser.storage.local.set({ scores: { a: { correct: 2, total: 3 } } });
  await dashboard(tests);
  await shows('900002 קורס');
  expect(root.querySelector('.calc')).toBeNull();
  expect(root.textContent).not.toContain(he.scoreCalculated.message);
});

const fresh = () => root.querySelector('.whats-new')!.textContent;
const activityRows = () => [
  ...root.querySelectorAll('.whats-new > ul li, .whats-new > details li'),
];
const files = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: 100 + i, title: `קובץ ${i}`, url: 'https://x/f' }));
const changed = (n: number) => ({ changes: { at: 1, files: files(n), posts: [] } });
const button = () => root.querySelector<HTMLButtonElement>('.whats-new > button');

test('what’s new: empty only when every course was checked', async () => {
  await withCourses([course(1, changed(0))]);
  await vi.waitFor(() => expect(fresh()).toContain(he.newNone.message));
  expect(button()).toBeNull();
});

test('what’s new: some courses not checked, all failed, and loading', async () => {
  await withCourses([course(1, changed(0)), course(2, { ...changed(1), changesFailed: true })]);
  await vi.waitFor(() => expect(fresh()).toContain(he.newNotChecked.message));
  expect(fresh()).toContain(he.savedData.message);
  expect(fresh()).not.toContain(he.newNone.message);
  expect(root.querySelector('.whats-new .notice a')!.textContent).toBe('קורס 2');
  // Nothing checked is on the list, so there is nothing to mark.
  expect(button()).toBeNull();

  render(null, root);
  await withCourses([course(1, {})]);
  await vi.waitFor(() => expect(fresh()).toContain(he.newAllFailed.message));

  render(null, root);
  await withCourses([course(1, {})], true);
  await vi.waitFor(() => expect(fresh()).toContain(he.loading.message));
  expect(fresh()).not.toContain(he.newAllFailed.message);
});

test('what’s new: the cap never hides a grade, then Seen and Undo', async () => {
  const activities = Array.from({ length: 12 }, (_, i) => ({
    id: i,
    kind: 'assign',
    title: `מטלה ${i}`,
    url: 'https://x/a',
    grade: '8',
  }));
  const seen = {
    baseUrl: 'https://moodle.example.ac.il',
    courses: { 1: { since: 0, baseline: {} } },
  };
  await browser.storage.local.set({ seen });
  await withCourses([course(1, { ...changed(3), activities })]);
  await vi.waitFor(() => expect(activityRows()).toHaveLength(15));
  expect(root.querySelectorAll('.whats-new details li')).toHaveLength(3);
  expect(fresh()).toContain(`${he.whatsNew.message} (15)`);

  const toggle = button()!;
  // The second click of a double click does nothing.
  toggle.dispatchEvent(new MouseEvent('click', { detail: 2 }));
  toggle.dispatchEvent(new MouseEvent('click', { detail: 1 }));
  await vi.waitFor(() => expect(toggle.textContent).toBe(he.newUndo.message));
  expect(activityRows()).toHaveLength(0);
  expect(root.querySelector('.whats-new [role=status]')!.textContent).toBe(he.newSeenDone.message);
  toggle.click();
  await vi.waitFor(() => expect(activityRows()).toHaveLength(15));
  expect(button()).toBe(toggle);
  expect(await browser.storage.local.get('seen')).toEqual({ seen });
});

test('what’s new: Seen keeps what an unchecked course still shows', async () => {
  await withCourses([course(1, changed(2)), course(2, { ...changed(1), changesFailed: true })]);
  await vi.waitFor(() => expect(activityRows()).toHaveLength(3));
  button()!.click();
  await vi.waitFor(() => expect(button()!.textContent).toBe(he.newUndo.message));
  expect(activityRows()).toHaveLength(1);
});

const card = () => root.querySelector('.next')!.textContent;
const TODAY = Date.parse('2027-01-10T08:00:00Z');
const hour = 3_600_000;
const saved = (items: object[], extra: object = {}) => ({ items, readAt: TODAY, ...extra });
const lessonAt = (start: number) => ({
  title: 'שיעור לדוגמה',
  room: '101',
  start,
  end: start + hour,
});
const examAt = (start: number) => ({
  course: 'קורס במבחן',
  type: 'מבחן',
  sitting: 'א',
  room: '',
  start,
  timed: true,
});

async function next(storage: object, reply?: object) {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl, ...storage });
  if (reply) sendMessage.mockResolvedValue(reply);
  render(<Dashboard />, root);
  await shows(he.whatsNext.message);
}
const says = (key: keyof typeof he) => vi.waitFor(() => expect(card()).toContain(he[key].message));
const silent = (...keys: (keyof typeof he)[]) =>
  keys.forEach((key) => expect(card()).not.toContain(he[key].message));

test('what’s next: not connected shows only the connect line for מידע-נט', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await next({});
  await says('nextConnect');
  await says('nextTaskFailed');
  silent('nextLesson', 'nextExam', 'savedData');
  expect(root.querySelector('.next a')!.getAttribute('href')).toBe('#tests');
  // No element may carry a tab's hash, or the browser jumps to it.
  expect(root.querySelector('#next, #new, #courses, #tests')).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['a homework list saved with the courses, while logged out', TODAY, 'courseNothingOpen'],
  ['only an older homework list', TODAY - 24 * hour, 'courseOpen'],
  ['no homework list', undefined, 'courseOpen'],
] as const)('a quiz missing from %s', async (_, fetchedAt, text) => {
  const baseUrl = 'https://moodle.example.ac.il';
  const url = `${baseUrl}/mod/quiz/view.php?id=7`;
  const quiz = { id: 7, kind: 'quiz', title: 'בוחן', url, due: TODAY + 48 * hour };
  const tracker = {
    baseUrl,
    fetchedAt: TODAY,
    courses: [{ id: 1, name: 'א', activities: [quiz] }],
  };
  await next({ tracker, ...(fetchedAt && { cache: { baseUrl, items: [], fetchedAt } }) });
  await shows(he.notLoggedIn.message);
  await vi.waitFor(() =>
    expect(root.querySelector('.course-info')!.textContent).toContain(he[text].message),
  );
  vi.mocked(Date.now).mockRestore();
});

test('what’s next: connected and never read', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await next({}, { ok: true, cache: { baseUrl, items: [], fetchedAt: TODAY } });
  await says('nextLessonsHint');
  await says('nextExamsHint');
  await says('noHomework');
  silent('testsReadAt', 'nextConnect');
  vi.mocked(Date.now).mockRestore();
});

test('what’s next: filled', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const item = (id: number, at: number) => ({
    id,
    kind: 'homework',
    title: `מטלה ${id}`,
    course: { id: 1, name: 'קורס' },
    at,
    actionable: true,
    url: `${baseUrl}/a`,
  });
  const marathons = [{ id: 7, title: 'מרתון', at: TODAY }];
  const courses = [{ id: 1, name: 'קורס', activities: [], marathons }];
  const lessons = saved([lessonAt(TODAY + 24 * hour), lessonAt(TODAY + 48 * hour)]);
  const exams = saved([examAt(TODAY + 72 * hour), examAt(TODAY - 72 * hour)]);
  const tracker = { baseUrl, fetchedAt: TODAY, courses };
  await browser.storage.local.set({
    tracker,
    cache: { baseUrl, items: [item(1, TODAY - hour), item(2, TODAY + hour)], fetchedAt: TODAY },
  });
  sendMessage.mockReturnValue(new Promise(() => {}));
  await next({ lessons, exams });
  await says('nextDateInPost');
  await shows('מטלה 2');
  await shows('קורס במבחן');
  expect(card()).toContain('מחר');
  expect(card()).toContain(`${he.nextMoreLessons.message} (1)`);
  expect(card()).toContain(`${he.group_overdue.message} (1)`);
  expect(root.querySelector<HTMLDetailsElement>('.next details[open]')).toBeNull();
  expect(card()).not.toContain(he.nextMoreExams.message);
  silent('nextOld', 'nextExamsPast', 'nextMarathonsUnchecked', 'nextTaskFailed');
  expect(root.querySelector('.next a[href$="d=7"]')).not.toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['nextUnreadable', saved([lessonAt(TODAY + hour)], { unreadable: true }), 'שיעור לדוגמה'],
  ['nextLessonsPast', saved([lessonAt(TODAY - 2 * hour)]), he.testsReadAt.message],
  ['nextOld', saved([lessonAt(TODAY + hour)], { readAt: TODAY - 8 * 86_400_000 }), 'שיעור לדוגמה'],
  ['nextNoLessons', saved([]), he.testsReadAt.message],
] as const)('what’s next: %s', async (key, lessons, also) => {
  await next({ lessons });
  await says(key);
  expect(card()).toContain(also);
  vi.mocked(Date.now).mockRestore();
});

test('what’s next: past exams, a failed refresh with saved tasks, unchecked boards', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const at = TODAY + 5 * hour;
  const task = { id: 1, kind: 'homework', title: 'מטלה', url: 'x', course: { name: 'קורס' }, at };
  await browser.storage.local.set({
    cache: { baseUrl, items: [task], fetchedAt: TODAY },
    tracker: { baseUrl, fetchedAt: TODAY, courses: [course(1, {})] },
  });
  await next({ exams: saved([examAt(TODAY - 72 * hour)]) });
  await says('nextExamsPast');
  await says('nextExamsHint');
  await says('nextTaskFailed');
  await says('savedData');
  // Their own date: the page's update time belongs to the courses.
  await says('updated');
  await says('nextMarathonsUnchecked');
  silent('noHomework');
  vi.mocked(Date.now).mockRestore();
});

const needed = () => root.querySelector('.needed')!;
const fields = () => [...needed().querySelectorAll('input')];
function type(...values: (string | undefined)[]) {
  values.forEach((value, i) => {
    if (value === undefined) return;
    fields()[i]!.value = value;
    fields()[i]!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const calcButton = (name: string) =>
  [...needed().querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  )!;
const answer = () => needed().querySelector('[role=status]')!.textContent;
const calculateGrade = () =>
  needed()
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

test('grade calculator: parts, focus, error and answer, with nothing stored', async () => {
  await dashboard();
  await vi.waitFor(() => expect(root.querySelector('.needed')).not.toBeNull());
  await shows(he.testsOpenHint.message);
  expect(needed().parentElement!.id).toBe('panel-tests');
  const written = vi.spyOn(browser.storage.local, 'set');
  const add = calcButton(he.calcAdd.message);
  expect(needed().querySelectorAll('fieldset button')).toHaveLength(0);

  type('80', '40');
  add.click();
  await vi.waitFor(() => expect(fields()).toHaveLength(6));
  await vi.waitFor(() => expect(document.activeElement).toBe(fields()[2]));
  type(undefined, undefined, '50', '60', '75');
  calculateGrade();
  await vi.waitFor(() =>
    expect(needed().querySelector('[role=alert]')!.textContent).toBe(he.calcWeightsError.message),
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(fields()[3]));
  expect(fields()[3]!.getAttribute('aria-invalid')).toBe('true');
  expect(fields()[3]!.getAttribute('aria-describedby')).toBe('calc-error');
  expect(answer()).toBe('');

  // Removing the first part keeps the second one's values.
  calcButton(`${he.calcRemove.message}: ${he.calcPart.message} 1`).click();
  await vi.waitFor(() => expect(fields()).toHaveLength(4));
  expect(document.activeElement).toBe(add);
  expect(fields().map((f) => f.value)).toEqual(['50', '60', '75', '']);
  await vi.waitFor(() => expect(needed().querySelector('#calc-error')).toBeNull());

  calculateGrade();
  await vi.waitFor(() => expect(answer()).toContain(he.calcImpossible.message));
  type(undefined, undefined, '60');
  await vi.waitFor(() => expect(answer()).toBe(''));
  calculateGrade();
  await vi.waitFor(() => expect(answer()).toContain(`${he.calcNeeded.message} 75`));
  expect(answer()).toContain('40%');
  expect(written).not.toHaveBeenCalled();
});

test('dashboard points to the official average once something was read', async () => {
  await dashboard();
  await shows(he.testsOpenHint.message);
  expect(root.textContent).not.toContain(he.averageHint.message);
  render(null, root);
  await dashboard({ readAt: 1, tests: [] });
  await shows(he.averageHint.message);
});

const ASK_BASE = 'https://moodle.example.ac.il';
const contactForm = { action: 'https://wwwi.colman.ac.il/yedion/login.aspx', code: 'FAKE000123' };
const head = (i = 0) => root.querySelectorAll<HTMLButtonElement>('.course-head button')[i]!;
const panel = () => root.querySelector('.ask')?.textContent ?? '';

/** Two courses: one with a card, one in the list without assignments. */
async function askPage(reply: unknown = { form: contactForm }) {
  const activity = { id: 1, kind: 'assign', title: 'מטלה', url: `${ASK_BASE}/y`, grade: '7' };
  const courses = [
    course(1, { activities: [activity] }),
    course(2, { activities: [], changesFailed: false }),
  ];
  sendMessage.mockImplementation(async (message: unknown) =>
    typeof message === 'string' ? { ok: false, error: 'NETWORK' } : reply,
  );
  await browser.storage.local.set({
    baseUrl: ASK_BASE,
    tracker: { baseUrl: ASK_BASE, fetchedAt: 1, courses },
  });
  render(<Dashboard />, root);
  await vi.waitFor(() => expect(root.querySelectorAll('.course-head button')).toHaveLength(2));
}

const posted: Record<string, string>[] = [];
function stubTab(tab: object | null = {}) {
  posted.length = 0;
  vi.spyOn(window, 'open').mockReturnValue(tab as Window | null);
  vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (
    this: HTMLFormElement,
  ) {
    posted.push({
      action: this.action,
      target: this.target,
      ...(Object.fromEntries(
        [...this.elements].map((e) => [
          (e as HTMLInputElement).name,
          (e as HTMLInputElement).value,
        ]),
      ) as Record<string, string>),
    });
  });
}

test('ask: posts the form once, keeps focus, and leaves no code behind', async () => {
  const tab = { opener: window as Window | null };
  await askPage();
  stubTab(tab);
  head().focus();
  head().click();
  // While busy, more presses on any course are ignored.
  head().click();
  head(1).click();
  await vi.waitFor(() => expect(panel()).toContain(he.askOpened.message));
  expect(posted).toEqual([
    {
      action: contactForm.action,
      target: expect.stringMatching(/^ask/),
      WhatToDo: 'SendMailToTeacher',
      CourseCode: 'FAKE000123',
    },
  ]);
  // The second click of a double click.
  head().dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
  expect(sendMessage.mock.calls.filter(([m]) => typeof m !== 'string')).toEqual([
    [{ ask: { courseId: 1, courseName: 'קורס 1' } }],
  ]);
  expect(document.activeElement).toBe(head());
  expect(head().getAttribute('aria-label')).toBe(`${he.askButton.message}: קורס 1`);
  expect(document.body.innerHTML).not.toContain('FAKE000123');
  expect(tab.opener).toBeNull();
  vi.mocked(window.open).mockRestore();
});

test('ask: loading while busy, then copy and a refused copy', async () => {
  let answer!: (reply: unknown) => void;
  await askPage(new Promise((resolve) => (answer = resolve)));
  stubTab();
  head().click();
  await vi.waitFor(() => expect(head().getAttribute('aria-disabled')).toBe('true'));
  expect(head().disabled).toBe(false);
  expect(head().getAttribute('aria-label')).toBe(`${he.loading.message}: קורס 1`);
  answer({ form: contactForm });
  await vi.waitFor(() => expect(panel()).toContain(he.askOpened.message));

  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error('no'));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const copy = root.querySelector<HTMLButtonElement>('.ask button')!;
  copy.click();
  await vi.waitFor(() => expect(copy.textContent).toBe(he.askCopied.message));
  expect(writeText).toHaveBeenCalledWith(askText('קורס 1'));
  copy.click();
  await vi.waitFor(() =>
    expect(root.querySelector('.ask-text')!.textContent).toBe(askText('קורס 1')),
  );
  vi.mocked(window.open).mockRestore();
});

test('ask: not connected opens nothing and offers to connect', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await askPage();
  stubTab();
  head().click();
  await vi.waitFor(() => expect(panel()).toContain(he.askConnect.message));
  expect(window.open).not.toHaveBeenCalled();
  expect(sendMessage.mock.calls.every(([m]) => typeof m === 'string')).toBe(true);
  root.querySelector<HTMLButtonElement>('.ask button')!.click();
  expect(request).toHaveBeenCalledWith({ origins: ['https://wwwi.colman.ac.il/*'] });
  // Connected: nothing left to press here.
  contains.mockResolvedValue(true);
  await browser.storage.local.set({ changed: 1 });
  await vi.waitFor(() => expect(root.querySelector('.ask button')).toBeNull());
  vi.mocked(window.open).mockRestore();
});

test.each([
  ['askLogin', `${ASK_BASE}/my/`],
  ['networkError', undefined],
  ['askManual', `${ASK_BASE}/course/view.php?id=2`],
] as const)('ask: %s is a notice, under the course that was pressed', async (state, href) => {
  await askPage({ state });
  stubTab();
  head(1).click();
  await vi.waitFor(() => expect(panel()).toContain(he[state].message));
  expect(root.querySelector('details .ask.notice')).not.toBeNull();
  expect(root.querySelector('.ask a')?.getAttribute('href')).toBe(href);
  expect(window.open).not.toHaveBeenCalled();
  vi.mocked(window.open).mockRestore();
});

test.each([
  ['the click no longer counts', {}, false],
  ['no tab opens', null, true],
])('ask: manual when %s', async (_, tab, isActive) => {
  await askPage();
  stubTab(tab);
  Object.defineProperty(navigator, 'userActivation', {
    value: { isActive },
    configurable: true,
  });
  head().click();
  await vi.waitFor(() => expect(panel()).toContain(he.askManual.message));
  expect(posted).toEqual([]);
  Object.defineProperty(navigator, 'userActivation', { value: undefined, configurable: true });
  vi.mocked(window.open).mockRestore();
});

test('ask: the date the form was last opened', async () => {
  await browser.storage.local.set({ asked: { 2: Date.parse('2027-01-10T08:00:00Z') } });
  await askPage();
  await shows(he.askLast.message);
  expect(root.querySelectorAll('.ask-date')).toHaveLength(1);
  expect(root.querySelector('details .ask-date bdi')!.textContent).toContain('2027');
});

const shownPanel = () => [...root.querySelectorAll('.panel:not([hidden])')].map((p) => p.id);
const goTo = async (hash: string) => {
  location.hash = hash;
  await vi.waitFor(() => expect(shownPanel()).toEqual([`panel-${hash}`]));
};
const tabLink = (hash: string) =>
  root.querySelector<HTMLAnchorElement>(`.tabs a[href="#${hash}"]`)!;

test('tabs: the hash picks one, and an unknown hash gives What’s next', async () => {
  location.hash = 'courses';
  await dashboard();
  await vi.waitFor(() => expect(shownPanel()).toEqual(['panel-courses']));
  expect(tabLink('courses').getAttribute('aria-current')).toBe('page');
  await vi.waitFor(() =>
    expect(document.title).toBe(`${he.linkCourses.message} · ${he.extName.message}`),
  );
  await shows(he.coursesNotLoaded.message);
  await goTo('new');
  location.hash = 'nothing';
  await vi.waitFor(() => expect(shownPanel()).toEqual(['panel-next']));
  expect(root.querySelectorAll('[aria-current]')).toHaveLength(1);
});

test('tabs: a link inside a panel moves focus to the new panel, a tab link keeps it', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await dashboard();
  const connect = await element<HTMLAnchorElement>('#panel-next a[href="#tests"]');
  connect.focus();
  await goTo('tests');
  await focused('#panel-tests');
  tabLink('new').focus();
  await goTo('new');
  expect(document.activeElement).toBe(tabLink('new'));
});

test('tabs: typed values survive a switch, and the error is on every tab', async () => {
  await dashboard();
  await shows(he.notLoggedIn.message);
  await goTo('tests');
  await element('.needed input');
  type('80');
  for (const hash of ['next', 'new', 'courses', 'tests']) {
    await goTo(hash);
    const alert = [...root.querySelectorAll('[role=alert]')].find((a) =>
      a.textContent!.includes(he.notLoggedIn.message),
    )!;
    expect(alert.closest('.panel')).toBeNull();
  }
  expect(fields()[0]!.value).toBe('80');
});

test('tabs: the badge counts what is new and clears with Mark all as seen', async () => {
  await withCourses([course(1, changed(2))]);
  const badge = () => tabLink('new').querySelector('.badge')?.textContent;
  await vi.waitFor(() => expect(badge()).toBe('2'));
  button()!.click();
  await vi.waitFor(() => expect(badge()).toBeUndefined());
  button()!.click();
  await vi.waitFor(() => expect(badge()).toBe('2'));
  render(null, root);
  await withCourses([course(1, changed(100))]);
  await vi.waitFor(() => expect(badge()).toBe('99+'));
});

test('alerts point to the other tabs, and leave out the open one', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({
    baseUrl,
    lessons: { items: [], readAt: 1, unreadable: true },
    tests: { tests: [], readAt: 1, unreadable: true },
  });
  const tracker = { baseUrl, fetchedAt: 1, courses: [course(1, {})] };
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker' ? { ok: true, tracker } : { ok: false, error: 'NETWORK' },
  );
  render(<Dashboard />, root);
  const links = () =>
    [...root.querySelectorAll('.alerts a')].map((a) => a.getAttribute('href') ?? '');
  await vi.waitFor(() => expect(links()).toEqual(['#courses', '#tests']));
  // The task and lesson problems are on this tab already.
  expect(root.querySelector('.alerts a')!.getAttribute('aria-label')).toBe(
    `${he.alertDetails.message}: ${he.linkCourses.message}`,
  );
  await goTo('new');
  await vi.waitFor(() => expect(links()).toEqual(['#next', '#courses', '#next', '#tests']));
});

test('short names are shown, with the full name one hover away', async () => {
  const full = '2027 א מבוא לניהול כהן דנה';
  await browser.storage.local.set({ exams: { items: [{ course: 'מבוא לניהול' }], readAt: 1 } });
  await withCourses([{ id: 1, name: full, activities: [], gradePosts: [post(5)] }]);
  await vi.waitFor(() => {
    const heading = root.querySelector('.course-list h3')!;
    expect(heading.textContent).toBe('מבוא לניהול');
    expect(heading.getAttribute('title')).toBe(full);
  });
  expect(root.querySelector('.course-head a')!.textContent).toBe(full);
  expect(root.querySelector('.grade-posts li bdi')!.getAttribute('title')).toBe(full);
  // Only the screen is shortened.
  const { tracker } = await browser.storage.local.get('tracker');
  expect(JSON.stringify(tracker)).not.toContain('fullName');
});

const calendar = () => root.querySelector('.calendar')!;
const calText = () => calendar().textContent!;
const boxes = (group: 'tasks' | 'exams') => [
  ...calendar().querySelectorAll<HTMLInputElement>(`ul[aria-labelledby=cal-${group}] input`),
];
const all = () => calendar().querySelector<HTMLInputElement>('.cal-all input')!;
const save = () => calendar().querySelector<HTMLButtonElement>('button.primary')!;
const task = (id: number) => ({
  id,
  kind: 'homework',
  title: `מטלה ${id}`,
  course: { id: 1, name: 'קורס' },
  at: TODAY + id * hour,
  actionable: true,
  url: 'https://moodle.example.ac.il/a',
});
const homework = (...ids: number[]) => ({
  baseUrl: 'https://moodle.example.ac.il',
  items: ids.map(task),
  fetchedAt: TODAY,
});

test('calendar: Select all, mixed state, and an item that arrives later is ticked', async () => {
  const cache = homework(1, 2);
  await next({ cache }, { ok: true, cache });
  await vi.waitFor(() => expect(save().textContent).toBe(`${he.calDownload.message} (2)`));
  expect(boxes('tasks').map((b) => b.checked)).toEqual([true, true]);
  expect(calendar().querySelector('.cal-title')!.textContent).toBe('הגשה: מטלה 1 · קורס');

  boxes('tasks')[0]!.click();
  await vi.waitFor(() => expect(all().indeterminate).toBe(true));
  expect(save().textContent).toBe(`${he.calDownload.message} (1)`);
  all().click();
  await vi.waitFor(() => expect(boxes('tasks').map((b) => b.checked)).toEqual([true, true]));
  expect(all().indeterminate).toBe(false);
  all().click();
  await vi.waitFor(() => expect(save().disabled).toBe(true));
  expect(save().textContent).toBe(`${he.calDownload.message} (0)`);

  sendMessage.mockResolvedValue({ ok: true, cache: homework(1, 2, 3) });
  [...root.querySelectorAll('button')].find((b) => b.textContent === he.refresh.message)!.click();
  await vi.waitFor(() =>
    expect(boxes('tasks').map((b) => b.checked)).toEqual([false, false, true]),
  );
  vi.mocked(Date.now).mockRestore();
});

test('calendar: no download while loading', async () => {
  sendMessage.mockReturnValue(new Promise(() => {}));
  await next({ cache: homework(1) });
  await vi.waitFor(() => expect(boxes('tasks')).toHaveLength(1));
  expect(save().disabled).toBe(true);
  expect(save().textContent).toBe(he.loading.message);
  vi.mocked(Date.now).mockRestore();
});

test('calendar: saved exams of a disconnected מידע-נט are not offered', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  const cache = homework(1);
  await next({ cache, exams: saved([examAt(TODAY + 72 * hour)]) }, { ok: true, cache });
  await vi.waitFor(() => expect(calText()).toContain(he.calNoExams.message));
  expect(calText()).not.toContain('קורס במבחן');
  expect(calendar().querySelector('a[href="#tests"]')).not.toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['never read', undefined, ['nextExamsHint']],
  ['unreadable', saved([], { unreadable: true }), ['nextUnreadable']],
  ['all passed', saved([examAt(TODAY - 72 * hour)]), ['nextExamsPast', 'nextExamsHint']],
  ['empty', saved([]), ['nextNoExams', 'testsReadAt']],
] as const)('calendar: no exams, %s', async (_, exams, keys) => {
  await next({ ...(exams && { exams }) });
  await vi.waitFor(() => {
    const notice = [...calendar().querySelectorAll('.notice')].at(-1)!.textContent;
    for (const key of ['calNoExams', ...keys] as const) expect(notice).toContain(he[key].message);
  });
  // Nothing at all to save: logged out, and no exams.
  await vi.waitFor(() => expect(calText()).toContain(he.calNoTasks.message));
  expect(save()).toBeNull();
  expect(calText()).not.toContain(he.calNotIncluded.message);
  vi.mocked(Date.now).mockRestore();
});
