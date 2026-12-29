import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { Header } from '../../components/Page';
import { App as Dashboard } from '../../entrypoints/dashboard/App';
import { Options } from '../../entrypoints/options/Options';
import { App } from '../../entrypoints/popup/App';
import { toItem } from '../../lib/moodle/items';
import { askText } from '../../lib/yedion/ask';
import timeline from '../fixtures/timesort-60d.json';
import { stubLocks } from '../fixtures/locks';
import { sheet, type Cell } from '../fixtures/xlsx';
import { videosList } from '../e2e/mockMoodle';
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
  await vi.waitFor(() => expect(removed.size).toBe(2));
  contains.mockResolvedValue(false);
  removed.forEach((f) => f());
  await shows(he.accessMissing.message);
});

test('settings page saves the prefilled Colman address', async () => {
  render(<Options />, root);
  await shows(he.settingsTitle.message);
  expect(root.querySelector('input')!.value).toBe('https://moodle.colman.ac.il');
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  // Asked for in the submit itself, or Chrome would show no prompt.
  expect(request).toHaveBeenCalledOnce();
  await shows(he.savedMark.message);
  expect(root.querySelector('.ok-mark .icon')).not.toBeNull();
  // The form gives way to one line.
  await shows(`${he.connectedTo.message}https://moodle.colman.ac.il`);
  expect(root.querySelector('form')).toBeNull();
});

const headings = () => [...root.querySelectorAll('h2')].map((h) => h.textContent);

test('settings page: what people change comes first, a missing connection before it', async () => {
  const {
    settingsReminders: reminders,
    settingsDisplay: display,
    settingsConnection: moodle,
    settingsYedion,
  } = he;
  render(<Options />, root);
  await shows(he.settingsTitle.message);
  await vi.waitFor(() =>
    expect(headings()).toEqual([
      moodle.message,
      reminders.message,
      display.message,
      settingsYedion.message,
    ]),
  );
  await browser.storage.local.set({ baseUrl: 'https://moodle.colman.ac.il' });
  await vi.waitFor(() =>
    expect(headings()).toEqual([
      reminders.message,
      display.message,
      moodle.message,
      settingsYedion.message,
    ]),
  );
  expect(root.querySelector('form')).toBeNull();
  root.querySelector<HTMLButtonElement>('button.change')!.click();
  await vi.waitFor(() => expect(document.activeElement).toBe(root.querySelector('#url')));
  // A refused save: the form stays, says why, and nothing claims to be saved.
  request.mockResolvedValue(false);
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await shows(he.accessDenied.message);
  expect(root.querySelector('form')).not.toBeNull();
  expect(root.querySelector('.connected [role=status]')!.textContent).toBe('');
});

test('settings page: without access the address form is open', async () => {
  contains.mockResolvedValue(false);
  await browser.storage.local.set({ baseUrl: 'https://moodle.colman.ac.il' });
  render(<Options />, root);
  await shows(he.accessMissing.message);
  expect(root.querySelector('form')).not.toBeNull();
  expect(headings()[0]).toBe(he.settingsConnection.message);
});

test('settings page: saved is said only when it was, a failure stays', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const set = vi.spyOn(browser.storage.local, 'set');
  render(<Options />, root);
  const box = () => root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  const said = () => box().closest('.set')!.querySelector('[role=status]')!.textContent;
  await vi.waitFor(() => expect(box()?.disabled).toBe(false));
  expect(said()).toBe('');
  box().click();
  await vi.waitFor(() => expect(said()).toBe(he.savedMark.message));
  await vi.advanceTimersByTimeAsync(3000);
  await vi.waitFor(() => expect(said()).toBe(''));
  set.mockRejectedValueOnce(new Error('full'));
  box().click();
  await vi.waitFor(() => expect(said()).toBe(he.saveFailed.message));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(said()).toBe(he.saveFailed.message);
  set.mockRestore();
  vi.useRealTimers();
});

test('settings page: a dark mode choice that cannot be kept is not said to be saved', async () => {
  vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
    throw new Error('full');
  });
  render(<Options />, root);
  await shows(he.themeLabel.message);
  const select = [...root.querySelectorAll('select')].find((s) => s.textContent!.includes('פועל'))!;
  select.value = 'dark';
  select.dispatchEvent(new Event('change'));
  await shows(he.saveFailed.message);
  expect(select.value).toBe('');
  expect(select.closest('.set')!.querySelector('.icon')).toBeNull();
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
  await shows(he.noOpenHomework.message);
  expect(root.textContent).not.toContain(he.tasksUnknown.message);
});

test.each([
  ['the list failed', 0, false],
  ['the list is over a day old', 2 * 86_400_000, true],
])('popup never says "none" when %s', async (_, age, ok) => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = { baseUrl, items: [], fetchedAt: Date.now() - age };
  await browser.storage.local.set({ baseUrl, cache });
  sendMessage.mockResolvedValue(ok ? { ok, cache } : { ok, error: 'NETWORK' });
  render(<App />, root);
  await shows(he.tasksUnknown.message);
  expect(root.textContent).not.toContain(he.noOpenHomework.message);
});

test('popup never says "none" from own tasks alone, with no homework list ever read', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const course = { id: 1, name: 'קורס' };
  const task = { id: 1, title: 'משימה', course, at: Date.now(), dated: 0, done: Date.now() };
  const open = { ...task, id: 2, done: undefined, at: Date.now() - 86_400_000 };
  await browser.storage.local.set({ baseUrl, ownTasks: { [baseUrl]: [task] } });
  render(<App />, root);
  await shows(he.notLoggedIn.message);
  expect(root.textContent).not.toContain(he.noOpenHomework.message);
  // An own open task is listed as before.
  await browser.storage.local.set({ ownTasks: { [baseUrl]: [open] } });
  render(null, root);
  render(<App />, root);
  await shows('משימה');
  expect(root.textContent).not.toContain(he.noOpenHomework.message);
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
  expect(root.querySelectorAll('nav a')).toHaveLength(6);
  expect(root.querySelector('nav a')!.getAttribute('href')).toMatch(/dashboard\.html#posts\/help$/);
  expect([...root.querySelectorAll('.badge')].map((b) => b.textContent)).toEqual(['2']);
  const links = [...root.querySelectorAll('.courses a')].map((a) => a.getAttribute('href'));
  expect(links).toEqual([
    `${baseUrl}/course/view.php?id=101`,
    `${baseUrl}/mod/assign/index.php?id=101`,
  ]);
});

const popupItem = (id: number, at: number, extra: object = {}) => ({
  id,
  kind: 'homework',
  title: `פריט ${id}`,
  course: { id: 1, name: '2027 א קורס לדוגמה כהן דנה' },
  at,
  durationMs: 0,
  actionable: true,
  url: 'https://moodle.example.ac.il/x',
  ...extra,
});
const popupRow = (id: number) =>
  [...root.querySelectorAll('a.item')].find(
    (a) => a.querySelector('b')!.textContent === `פריט ${id}`,
  )!;

test('popup: course colour by ID and short name, which arrive with the first refresh', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({
    baseUrl,
    tests: { tests: [{ course: '900001 קורס לדוגמה' }], readAt: 1 },
  });
  const full = '2027 א קורס לדוגמה כהן דנה';
  const other = { id: 2, name: 'קורס אחר' };
  const later = Date.now() + 40 * 86_400_000;
  const cache = {
    baseUrl,
    fetchedAt: Date.now(),
    items: [popupItem(1, later), popupItem(2, later, { course: other })],
    courses: [{ id: 1, name: full }],
  };
  sendMessage.mockImplementation(async () => {
    await browser.storage.local.set({ courseColors: { baseUrl, slots: { 1: 4 } } });
    return { ok: true, cache };
  });
  render(<App />, root);
  await vi.waitFor(() => expect(popupRow(1).className).toBe('item c4'));
  expect(popupRow(1).querySelector('.muted bdi')!.textContent).toBe('קורס לדוגמה');
  expect(popupRow(1).getAttribute('title')).toBe(full);
  // Not in the course list, and without a saved colour: its own name, and no guess.
  expect(popupRow(2).className.trim()).toBe('item');
  expect(popupRow(2).querySelector('.muted bdi')!.textContent).toBe('קורס אחר');
  const course = root.querySelector('.courses li')!;
  expect(course.className).toBe('item c4');
  expect(course.querySelector('.course-links')!.getAttribute('aria-label')).toBe(
    `${he.courseAssignments.message}: קורס לדוגמה`,
  );
});

test('popup: what stands beside the title', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  const baseUrl = 'https://moodle.example.ac.il';
  const now = Date.parse('2027-01-10T08:00:00Z');
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const day = 86_400_000;
  const meeting = { kind: 'meeting', durationMs: day };
  const items = [
    popupItem(1, now - day),
    popupItem(2, now - day, { actionable: false }),
    popupItem(3, now + 4 * day - 60_000),
    popupItem(4, now + 4 * day),
    popupItem(5, now - 60_000, meeting),
  ];
  const show = async (items: object[]) => {
    render(null, root);
    await browser.storage.local.set({ baseUrl, cache: { baseUrl, items, fetchedAt: now } });
    render(<App />, root);
    await shows(`פריט`);
  };
  const end = (id: number) => popupRow(id).querySelector('b')!.nextElementSibling!;
  await show(items);
  expect([1, 2, 3, 4, 5].map((id) => end(id).className)).toEqual([
    'pill bad',
    'rel',
    'pill warn',
    'rel',
    'pill now-on',
  ]);
  expect(end(1).querySelector('.icon')).not.toBeNull();
  expect(end(3).querySelector('.icon')).not.toBeNull();
  expect(end(5).textContent).toBe(he.meetingNow.message);
  // A meeting that has not begun is plain, however soon.
  await show([popupItem(6, now + 3_600_000, meeting)]);
  expect(end(6).className).toBe('rel');
  vi.mocked(Date.now).mockRestore();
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

test('settings page: days before the reminder', async () => {
  await browser.storage.local.set({ reminderDays: 7 });
  render(<Options />, root);
  await shows(he.reminderLead.message);
  const select = () => root.querySelector('select')!;
  const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  await vi.waitFor(() => expect(select().disabled).toBe(false));
  expect(select().value).toBe('7');
  select().value = '1';
  select().dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(async () =>
    expect(await browser.storage.local.get('reminderDays')).toEqual({ reminderDays: 1 }),
  );
  box.click();
  await vi.waitFor(() => expect(select().disabled).toBe(true));
  expect(select().value).toBe('1');
  box.click();
  await vi.waitFor(() => expect(select().disabled).toBe(false));
});

test('settings page: 3 days until something is chosen', async () => {
  render(<Options />, root);
  await shows(he.reminderLead.message);
  await vi.waitFor(() => expect(root.querySelector('select')!.disabled).toBe(false));
  expect(root.querySelector('select')!.value).toBe('3');
});

const panelOf = (tab: string) => root.querySelector(`#panel-${tab}`)!;
const textOf = (tab: string) => root.querySelector(`#panel-${tab}`)?.textContent ?? '';
const inTab = (tab: string, text: string) => vi.waitFor(() => expect(textOf(tab)).toContain(text));
const unchecked = () => root.querySelector('.unchecked')?.textContent ?? '';
const uncheckedLinks = () => [...root.querySelectorAll('.unchecked a')];
const groupNames = (tab: string) =>
  [...panelOf(tab).querySelectorAll('.course-card h2')].map((h) => h.textContent);

test('dashboard shows saved data together with the error', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const activities = [
    { id: 1, kind: 'quiz', title: 'בוחן לדוגמה', url: `${baseUrl}/x`, grade: '8', max: '10' },
    { id: 2, kind: 'assign', title: 'מטלה', url: `${baseUrl}/y`, grade: '7', max: null },
    { id: 3, kind: 'assign', title: 'מטלה במילה', url: `${baseUrl}/z`, grade: 'הוגש' },
  ];
  const courses = [
    { id: 1, name: 'קורס לדוגמה', activities, posts: [] },
    { id: 2, name: 'קורס שנכשל', activities: [], failed: true },
    { id: 3, name: 'קורס ריק', activities: [], posts: [] },
  ];
  await browser.storage.local.set({ baseUrl, tracker: { baseUrl, fetchedAt: 1, courses } });
  // Without the מידע-נט connection, which the Moodle side must not need.
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  render(<Dashboard />, root);
  await shows(he.notLoggedIn.message);
  await inTab('tests', 'בוחן לדוגמה');
  expect(sendMessage).toHaveBeenCalledWith('tracker');
  expect(root.textContent).toContain(he.savedData.message);
  expect(root.querySelector('[role=alert] a')!.getAttribute('href')).toBe(`${baseUrl}/my/`);
  // Two labelled parts, and a grade that is a word stays plain.
  const part = (name: string) =>
    [...panelOf('tests').querySelectorAll(`.${name} .row`)].map((row) => row.textContent);
  expect(part('tests-part')).toEqual([`בוחן לדוגמה${he.columnGrade.message}: 8 / 10`]);
  expect(part('tasks-part')).toEqual([
    `מטלה${he.columnGrade.message}: 7`,
    `מטלה במילה${he.columnGrade.message}: הוגש`,
  ]);
  expect(panelOf('tests').querySelector('.grade b bdi')!.getAttribute('dir')).toBe('ltr');
  // Graded work has left the tasks; the failed course and the empty one are still named.
  expect(textOf('tasks')).not.toContain('בוחן לדוגמה');
  expect(groupNames('tasks')).toEqual(['קורס שנכשל']);
  expect(textOf('tasks')).toContain(he.courseNotLoaded.message);
  expect(textOf('tasks')).toContain(he.courseFailed.message);
  // Under a failed list no course is named as having nothing.
  expect(textOf('tasks')).not.toContain(he.tasksNone.message);
  expect(panelOf('tasks').querySelector('.course-card .inside a')!.getAttribute('href')).toBe(
    `${baseUrl}/course/view.php?id=2`,
  );
  expect(root.querySelector('summary a, summary button')).toBeNull();
});

const dashboard = async (tests?: object) => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl, ...(tests && { tests }) });
  render(<Dashboard />, root);
};
const link = () => panelOf('tests').querySelector('.box a')?.getAttribute('href');

test('dashboard offers to connect מידע-נט', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await dashboard();
  await shows(he.testsConnectHint.message);
  expect(root.textContent).not.toContain(he.averageHint.message);
  panelOf('tests').querySelector<HTMLButtonElement>('.box button')!.click();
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
  await shows(he.oldestReadAt.message);
  // No course is matched without a tracker: each name gets its own block.
  expect(groupNames('tests')).toEqual(['קורס א', 'קורס ב']);
  expect(textOf('tests')).toContain(he.courseUnknown.message);
  const files = [...panelOf('tests').querySelectorAll('.course-card .row')].map((row) =>
    [...row.querySelectorAll('button')].map((b) => b.textContent),
  );
  expect(files).toEqual([[he.fileNotebook.message], []]);
});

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
  await shows(he.tabPosts.message);
}

const postLinks = () =>
  [...panelOf('posts').querySelectorAll('.row a')].map((a) => a.getAttribute('href'));

test('posts: courses by their newest, unknown dates last, linked by ID', async () => {
  location.hash = 'posts/grades';
  await withCourses([
    course(1, {
      posts: [post(5), post(6, 1000), { id: 8, title: 'שינוי חדר', at: 3000 }],
      changes: { at: 1, files: [], posts: [] },
    }),
    course(2, { posts: [post(7, 2000)], changes: { at: 1, files: [], posts: [] } }),
  ]);
  await vi.waitFor(() =>
    expect(postLinks()).toEqual(
      [7, 6, 5].map((id) => `https://moodle.example.ac.il/mod/forum/discuss.php?d=${id}`),
    ),
  );
  expect(unchecked()).toBe('');
});

test('posts: empty only when every course was checked', async () => {
  await withCourses([course(1, { posts: [], changes: { at: 1, files: [], posts: [] } })]);
  await inTab('posts', he.postsEmpty.message);
});

test('posts: some courses not checked, saved rows stay', async () => {
  const changes = { at: 1, files: [], posts: [] };
  await withCourses([
    course(1, { posts: [], changes }),
    course(2, { posts: [post(5)], postsFailed: true, changes }),
    course(3, { changes }),
  ]);
  await inTab('posts', 'ציון 5');
  expect(textOf('posts')).not.toContain(he.postsEmpty.message);
  expect(uncheckedLinks().map((a) => a.textContent)).toEqual(['קורס 2', 'קורס 3']);
  expect(uncheckedLinks().map((a) => a.getAttribute('href'))).toEqual(
    [2, 3].map((id) => `https://moodle.example.ac.il/course/view.php?id=${id}`),
  );
  // Only the checked course is said to have nothing, on a card with nothing to open.
  const calm = [...panelOf('posts').querySelectorAll('.course-card.calm')];
  expect(calm.map((c) => c.textContent)).toEqual([`קורס 1${he.postsNone.message}`]);
  expect(calm[0]!.querySelector('details, a, button')).toBeNull();
  // Not under a topic.
  location.hash = 'posts/grades';
  await vi.waitFor(() => expect(panelOf('posts').querySelector('.calm')).toBeNull());
});

test('posts: data saved without the field counts as not checked', async () => {
  await withCourses([course(1, {})]);
  await vi.waitFor(() => expect(unchecked()).toBe(he.alertPartial.message));
  expect(textOf('posts')).not.toContain(he.postsEmpty.message);
});

test('posts: loading, not "not checked", during the first load', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  await browser.storage.local.set({ baseUrl });
  sendMessage.mockReturnValue(new Promise(() => {}));
  render(<Dashboard />, root);
  await inTab('posts', he.loading.message);
  expect(unchecked()).toBe('');
  expect(root.querySelector('header .seen')).toBeNull();
  expect(root.querySelectorAll('.count')).toHaveLength(0);
  expect(root.querySelector('.now')!.textContent).toContain(he.loading.message);
});

test('posts: logged out with nothing saved', async () => {
  await dashboard();
  await inTab('posts', he.coursesNotLoaded.message);
  expect(textOf('posts')).not.toContain(he.postsEmpty.message);
  expect(textOf('tasks')).toContain(he.coursesNotLoaded.message);
  expect(textOf('tasks')).not.toContain(he.noOpenHomework.message);
});

test('posts: one list without a second heading, and every course can be asked for a session', async () => {
  location.hash = 'posts';
  const posts = [1, 2, 3, 4, 5].map((id) => post(id, id * 1000));
  await withCourses([
    course(1, { posts }),
    course(2, { posts: [] }),
    course(3, { name: 'לומדה לדוגמה', posts: [] }),
  ]);
  await vi.waitFor(() => expect(panelOf('posts').querySelectorAll('.row')).toHaveLength(5));
  expect(panelOf('posts').querySelector('.part')).toBeNull();
  expect(panelOf('posts').querySelectorAll('.ask-button')).toHaveLength(0);
  location.hash = 'posts/help';
  await vi.waitFor(() => expect(groupNames('posts')).toEqual(['קורס 1', 'קורס 2']));
  expect(panelOf('posts').querySelectorAll('.ask-button')).toHaveLength(2);
  // A course without messages there has its name and the buttons only.
  const empty = panelOf('posts').querySelectorAll('.course-card')[1]!;
  expect(empty.querySelector('details, .row')).toBeNull();
  expect(empty.querySelectorAll('button')).toHaveLength(2);
});

test('posts: help says which course was not checked, and keeps every help post', async () => {
  location.hash = 'posts/help';
  const help = (id: number) => ({ id, title: 'שעות קבלה', at: 1000 });
  const changes = { at: 1, files: [], posts: [] };
  await withCourses([
    course(1, { posts: [help(5)], postsFailed: true, changes }),
    // No lecturer to ask, yet its post is counted on the button, so it shows.
    course(2, { name: 'לומדה לדוגמה', posts: [help(6)], changes }),
  ]);
  await inTab('posts', he.postsNotChecked.message);
  expect(panelOf('posts').querySelectorAll('.row')).toHaveLength(2);
  expect(panelOf('posts').querySelectorAll('.ask-button')).toHaveLength(1);
  expect(textOf('posts').split(he.postsNotChecked.message)).toHaveLength(2);
});

test('posts: nothing found, but not every course was checked', async () => {
  await withCourses([course(1, { posts: [] }), course(2, {})]);
  await inTab('posts', he.postsEmptyPartial.message);
  expect(textOf('posts')).not.toContain(he.postsEmpty.message);
});

test.each([
  ['today', 0, true],
  ['tomorrow', 1, true],
  ['past', -2, false],
] as const)('posts: a marathon %s', async (_, ahead, pill) => {
  const now = Date.parse('2027-01-10T08:00:00Z');
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const title = `מרתון ${10 + ahead}.1.2027`;
  await withCourses([course(1, { posts: [{ id: 5, title, at: now }] })]);
  await inTab('posts', he.marathonOn.message);
  const sub = panelOf('posts').querySelector('.row .sub')!;
  const found = sub.querySelector('.pill.warn')?.textContent;
  expect(found).toBe(pill ? (ahead ? 'מחר' : 'היום') : undefined);
  expect(!!sub.querySelector('.pill.warn .icon')).toBe(pill);
  if (!pill) expect(sub.textContent).not.toContain('לפני');
  vi.mocked(Date.now).mockRestore();
});

test.each([
  [3, true],
  [4, false],
])('tests: an exam %i days away', async (days, warn) => {
  await next({ exams: saved([examAt(TODAY + days * 24 * hour)]) });
  await says('tests', 'partTests');
  expect(!!panelOf('tests').querySelector('.row .pill.warn')).toBe(warn);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['0', '100', '0%'],
  ['100', '100', '100%'],
  ['45', '60', '75%'],
  // A bonus, a text, no maximum: no bar.
  ['105', '100', null],
  ['עבר', '100', null],
  ['90', null, null],
  ['0', '0', null],
])('tests: a graded %s of %s gets a bar of %s', async (grade, max, width) => {
  const work = { id: 1, kind: 'assign', title: 'עבודה', url: 'https://x/a', grade, max };
  await withCourses([course(1, { activities: [work] })]);
  await inTab('tests', 'עבודה');
  const row = panelOf('tests').querySelector('.tasks-part .row')!;
  expect(row.querySelector('.title')!.className).toBe('title plain');
  const meter = row.querySelector<HTMLElement>('.meter');
  expect(meter?.getAttribute('aria-hidden') ?? null).toBe(width && 'true');
  expect((meter?.firstElementChild as HTMLElement | undefined)?.style.inlineSize ?? null).toBe(
    width,
  );
});

test('tests: an exam has one line for its date and the time left', async () => {
  await next({ exams: saved([examAt(TODAY + 240 * hour)]) });
  await says('tests', 'partTests');
  const line = panelOf('tests').querySelector('.exam-date')!.parentElement!;
  expect(line.textContent).toMatch(/^.*\d.*\u00a0· בעוד 10 ימים$/);
  expect(line.querySelector('.left')!.textContent).toBe('בעוד 10 ימים');
  vi.mocked(Date.now).mockRestore();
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
  root.querySelector('.score-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
}

test('score: form opens with focus, and Cancel and Escape give it back', async () => {
  await dashboard(graded('טרם'));
  const open = await element<HTMLButtonElement>('.score-open');
  for (const close of [
    () => root.querySelector<HTMLButtonElement>('.score-form button[type=button]')!.click(),
    () =>
      root
        .querySelector('.score-form')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  ]) {
    open.click();
    await focused('.score-form input[inputmode]');
    expect(open.getAttribute('aria-expanded')).toBe('true');
    close();
    await vi.waitFor(() => expect(root.querySelector('.score-form')).toBeNull());
    await focused('.score-open');
  }
});

test('score: the file button is ours, in Hebrew, and shows the chosen name', async () => {
  await dashboard(graded('טרם'));
  (await element<HTMLButtonElement>('.score-open')).click();
  const input = await element<HTMLInputElement>('.pick input[type=file]');
  expect(input.required).toBe(true);
  expect(input.classList.contains('sr')).toBe(true);
  const pick = () => root.querySelector('.pick')!.textContent;
  expect(pick()).toContain(he.fileChoose.message);
  expect(pick()).toContain(he.fileNone.message);
  Object.defineProperty(input, 'files', { value: [new File([], 'תוצאות.xlsx')] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(pick()).toContain('תוצאות.xlsx'));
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
  (await element<HTMLButtonElement>('.score-open')).click();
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
  (await element<HTMLButtonElement>('.score-open')).click();
  await calculate('072', good);
  await shows(he.scoreUnofficial.message);
  expect(root.querySelector('.result .pill')!.textContent).toBe(
    `${he.scoreCalculated.message} 66.7`,
  );
  expect(root.querySelector('.result bdi[dir=ltr]')!.textContent).toBe('2 / 3');
  expect(root.querySelector('.pill.ok')).toBeNull();
  await focused('.result .pill');
  expect(await browser.storage.local.get('scores')).toEqual({
    scores: { a: { correct: 2, total: 3 } },
  });
  root.querySelector<HTMLButtonElement>('.result button')!.click();
  await focused('.score-open');
  expect(await browser.storage.local.get('scores')).toEqual({ scores: {} });
});

test.each([
  ['an official grade', graded('88')],
  ['no solution file', graded('טרם', { solution: false })],
])('score: nothing to show with %s', async (_, tests) => {
  await browser.storage.local.set({ scores: { a: { correct: 2, total: 3 } } });
  await dashboard(tests);
  await inTab('tests', he.courseUnknown.message);
  expect(root.querySelector('.score-open, .result')).toBeNull();
  expect(root.textContent).not.toContain(he.scoreCalculated.message);
});

/** `first`: module IDs are unique across courses. */
const files = (n: number, first: number) =>
  Array.from({ length: n }, (_, i) => ({ id: first + i, title: `קובץ ${i}`, url: 'https://x/f' }));
const changed = (n: number, first = 100) => ({
  posts: [],
  changes: { at: 1, files: files(n, first), posts: [] },
});
const button = () => root.querySelector<HTMLButtonElement>('header .seen');
const marks = () => root.querySelectorAll('.row .new');
const badge = (tab: string) => root.querySelector(`.tabs a[href="#${tab}"] .count`)?.textContent;

test('new: nothing to mark, some courses not checked, all failed', async () => {
  await withCourses([course(1, changed(0))]);
  await inTab('posts', he.postsEmpty.message);
  expect(button()).toBeNull();

  render(null, root);
  await withCourses([
    course(1, changed(0)),
    course(2, { ...changed(1, 200), changesFailed: true }),
  ]);
  await vi.waitFor(() => expect(uncheckedLinks().map((a) => a.textContent)).toEqual(['קורס 2']));
  // Nothing checked is new, so there is nothing to mark.
  await vi.waitFor(() => expect(marks()).toHaveLength(1));
  expect(button()).toBeNull();

  render(null, root);
  await withCourses([course(1, {})]);
  await vi.waitFor(() => expect(unchecked()).toBe(he.alertPartial.message));
});

test('new: every mark is counted, the files are five in sight, then Seen and Undo', async () => {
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
  await withCourses([course(1, { ...changed(7), activities })]);
  await vi.waitFor(() => expect(badge('tests')).toBe(`12 ${he.newCount.message}`));
  expect(badge('files')).toBe(`7 ${he.newCount.message}`);
  // No new grade hides in a fold, and the fold of files says what is inside.
  expect(panelOf('tests').querySelectorAll('.row .new')).toHaveLength(12);
  expect(panelOf('tests').querySelector('details details, .inside .part h3 .new')).toBeNull();
  expect(panelOf('files').querySelectorAll('.recent > ul > .row')).toHaveLength(5);
  expect(panelOf('files').querySelector('summary .new')!.textContent).toBe(
    `7 ${he.newCount.message}`,
  );

  const toggle = button()!;
  // The second click of a double click does nothing.
  toggle.dispatchEvent(new MouseEvent('click', { detail: 2 }));
  toggle.dispatchEvent(new MouseEvent('click', { detail: 1 }));
  await vi.waitFor(() => expect(toggle.textContent).toBe(he.newUndo.message));
  expect(marks()).toHaveLength(0);
  expect(root.querySelector('header .said')!.textContent).toBe(he.newSeenDone.message);
  toggle.click();
  await vi.waitFor(() => expect(badge('tests')).toBe(`12 ${he.newCount.message}`));
  expect(button()).toBe(toggle);
  expect(await browser.storage.local.get('seen')).toEqual({ seen });
});

test('new: Seen keeps what an unchecked course still shows', async () => {
  await withCourses([
    course(1, changed(2)),
    course(2, { ...changed(1, 200), changesFailed: true }),
  ]);
  await vi.waitFor(() => expect(badge('files')).toBe(`3 ${he.newCount.message}`));
  button()!.click();
  await vi.waitFor(() => expect(button()!.textContent).toBe(he.newUndo.message));
  expect(badge('files')).toBe(`1 ${he.newMark.message}`);
});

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
  await shows(he.tabWeek.message);
}
const says = (tab: string, key: keyof typeof he) => inTab(tab, he[key].message);
const silent = (tab: string, ...keys: (keyof typeof he)[]) =>
  keys.forEach((key) => expect(textOf(tab)).not.toContain(he[key].message));
const line = () => root.querySelector('.now')!.textContent;

test('week: not connected shows only the connect box for מידע-נט', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await next({});
  await says('week', 'weekConnectHint');
  await shows(he.notLoggedIn.message);
  silent('week', 'weekMissing', 'testsReadAt');
  panelOf('week').querySelector<HTMLButtonElement>('.box button')!.click();
  expect(request).toHaveBeenCalledOnce();
  // No element may carry a tab's hash, or the browser jumps to it.
  expect(root.querySelector('#tasks, #posts, #tests, #files, #week')).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['a homework list saved with the courses, while logged out', TODAY, true],
  ['only an older homework list', TODAY - 24 * hour, false],
  ['no homework list', undefined, false],
] as const)('a quiz missing from %s', async (_, fetchedAt, finished) => {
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
  await vi.waitFor(() => {
    const row = panelOf('tasks').querySelector('.row')!;
    // A finished quiz is under a heading of its own inside the card.
    expect(!!row.closest('.part')).toBe(finished);
  });
  vi.mocked(Date.now).mockRestore();
});

test('connected and never read', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [] };
  await next({ tracker }, { ok: true, cache: { baseUrl, items: [], fetchedAt: TODAY }, tracker });
  await says('week', 'weekMissing');
  await says('tests', 'examsMissing');
  await says('tests', 'examsLoad');
  await says('tests', 'testsOpenHint');
  await says('tasks', 'noOpenHomework');
  silent('tests', 'testsReadAt');
  silent('week', 'testsReadAt', 'weekConnectHint');
  vi.mocked(Date.now).mockRestore();
});

test('filled: every item in its tab, and the line above', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const item = (id: number, at: number) => ({
    id,
    kind: 'homework',
    title: `מטלה ${id}`,
    course: { id: 1, name: 'קורס' },
    at,
    actionable: true,
    url: `${baseUrl}/mod/assign/view.php?id=${id}`,
  });
  const posts = [{ id: 7, title: 'מרתון', at: TODAY }];
  const courses = [{ id: 1, name: 'קורס', activities: [], posts }];
  const lessons = saved([lessonAt(TODAY + 24 * hour), lessonAt(TODAY + 48 * hour)]);
  const exams = saved([examAt(TODAY + 72 * hour), examAt(TODAY - 72 * hour)]);
  const tracker = { baseUrl, fetchedAt: TODAY, courses };
  await browser.storage.local.set({
    tracker,
    cache: { baseUrl, items: [item(1, TODAY - hour), item(2, TODAY + hour)], fetchedAt: TODAY },
    courseColors: { baseUrl, slots: { 1: 4 } },
  });
  sendMessage.mockReturnValue(new Promise(() => {}));
  await next({ lessons, exams });
  await says('posts', 'nextDateInPost');
  await inTab('tasks', 'מטלה 2');
  await inTab('tests', 'קורס במבחן');
  await inTab('week', 'שיעור');
  expect(line()).toContain('מחר');
  expect(line()).toContain(`1 ${he.lineOverdue.message}`);
  expect(line()).toContain('מטלה 2');
  expect([...root.querySelectorAll('.now a')].map((a) => a.getAttribute('href'))).toEqual([
    '#tasks/1',
    // Handing in the next task, on its course's card.
    '#tasks/1',
    `${baseUrl}/mod/assign/view.php?id=2`,
    '#week',
    '#tests/exams',
  ]);
  // One section per day, and both lessons are in sight.
  expect(dayLists()).toHaveLength(2);
  expect(panelOf('week').querySelectorAll('.sem li')).toHaveLength(2);
  // The same colour for the course in every tab; an unmatched one has none.
  for (const tab of ['tasks', 'posts']) {
    expect(panelOf(tab).querySelector('.course-card')!.className).toBe('item course-card c4');
  }
  expect(panelOf('tests').querySelector('.course-card')!.className).toBe('item course-card none');
  expect(panelOf('tasks').querySelector('.row .pill.bad')!.textContent).toBe(
    `${he.lineOverdue.message}`,
  );
  silent('week', 'nextOld');
  silent('tests', 'nextExamsPast');
  expect(panelOf('posts').querySelector('a[href$="d=7"]')).not.toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['nextUnreadable', saved([lessonAt(TODAY + hour)], { unreadable: true }), '101'],
  ['nextLessonsPast', saved([lessonAt(TODAY - 2 * hour)]), he.testsReadAt.message],
  ['nextOld', saved([lessonAt(TODAY + hour)], { readAt: TODAY - 8 * 86_400_000 }), '101'],
  ['nextNoLessons', saved([]), he.testsReadAt.message],
] as const)('week: %s', async (key, lessons, also) => {
  await next({ lessons });
  await says('week', key);
  await inTab('week', also);
  vi.mocked(Date.now).mockRestore();
});

test('past exams, a failed refresh with saved tasks, unchecked boards', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const at = TODAY + 5 * hour;
  const task = {
    id: 1,
    kind: 'homework',
    title: 'מטלה',
    url: 'x',
    course: { id: 1, name: 'קורס' },
    at,
  };
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [course(1, {})] };
  await browser.storage.local.set({
    cache: { baseUrl, items: [task], fetchedAt: TODAY },
    tracker,
  });
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker' ? { ok: true, tracker } : { ok: false, error: 'NETWORK' },
  );
  await next({ exams: saved([examAt(TODAY - 72 * hour)]) });
  await says('tests', 'nextExamsPast');
  await says('tests', 'examsUpdate');
  await shows(he.nextTaskFailed.message);
  const failed = () => root.querySelector('.tasks-failed')!.textContent;
  // Their own date: the page's update time belongs to the courses.
  await vi.waitFor(() => expect(failed()).toContain(he.updated.message));
  expect(failed()).toContain(he.savedData.message);
  expect(unchecked()).toBe(he.alertPartial.message);
  silent('tasks', 'noOpenHomework');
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
  expect(needed().closest('.panel')!.id).toBe('panel-tests');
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
  location.hash = 'tests/grades';
  await dashboard({ readAt: 1, tests: [] });
  await shows(he.averageHint.message);
  // Only under the grades: the other views are about other things.
  await view('');
  silent('tests', 'averageHint');
});

const ASK_BASE = 'https://moodle.example.ac.il';
const contactForm = { action: 'https://wwwi.colman.ac.il/yedion/login.aspx', code: 'FAKE000123' };
const head = (i = 0) => root.querySelectorAll<HTMLButtonElement>('.ask-button')[i]!;
const panel = () => root.querySelector('.ask')?.textContent ?? '';

/** Two courses under the help topic. */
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
  location.hash = 'posts/help';
  render(<Dashboard />, root);
  await vi.waitFor(() => expect(root.querySelectorAll('.ask-button')).toHaveLength(2));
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
  await vi.waitFor(() => expect(panel()).toContain(he.askPreparing.message));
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
    [{ ask: { courseId: 1, courseName: 'קורס 1', id: expect.any(String) } }],
  ]);
  expect(document.activeElement).toBe(head());
  expect(head().getAttribute('aria-label')).toBe(`${he.askButton.message}: קורס 1`);
  expect(document.body.innerHTML).not.toContain('FAKE000123');
  expect(tab.opener).toBeNull();
  vi.mocked(window.open).mockRestore();
});

const FORM_URL = 'https://wwwi.colman.ac.il/yedion/login.aspx';
const executeScript = vi.fn();
const tabMessage = vi.fn();
const sendButton = () => root.querySelector<HTMLButtonElement>('.ask .primary');
const askMessages = () =>
  sendMessage.mock.calls.filter(([m]) => typeof m !== 'string') as unknown as [
    { ask: { id?: string } },
  ][];

/** The form's page reports for the last press. */
async function report(fields: object = {}, sender: object = { url: FORM_URL, tab: { id: 7 } }) {
  const askReady = {
    id: askMessages().at(-1)![0].ask.id,
    result: 'filled',
    text: askText('קורס 1'),
    lecturer: 'מרצה לדוגמה',
    email: 'a@example.com',
    phones: ['', '050-0000000'],
    ...fields,
  };
  await fakeBrowser.runtime.onMessage.trigger({ askReady }, sender as never, () => {});
}

/** A press on "בקשת שעת קבלה", up to the wait for the form's report. */
async function preparing() {
  executeScript.mockReset().mockResolvedValue([{ result: 'filled' }]);
  tabMessage.mockReset().mockResolvedValue(true);
  Object.assign(browser.scripting, { executeScript });
  Object.assign(browser.tabs, {
    sendMessage: tabMessage,
    get: vi.fn().mockResolvedValue({ id: 7, windowId: 1 }),
    update: vi.fn(),
    query: vi.fn().mockResolvedValue([{ id: 7 }]),
    getCurrent: vi.fn().mockResolvedValue({ id: 1 }),
    remove: vi.fn().mockResolvedValue(undefined),
  });
  Object.assign(browser.windows, { update: vi.fn() });
  await browser.storage.local.clear();
  await askPage();
  stubTab();
  head().focus();
  head().click();
  await vi.waitFor(() => expect(panel()).toContain(he.askPreparing.message));
}

test('ask: one "שליחה" writes and presses once, however often it is clicked', async () => {
  await preparing();
  await report();
  await vi.waitFor(() => expect(document.activeElement!.textContent).toBe(he.askSendTitle.message));
  expect(executeScript).not.toHaveBeenCalled();
  expect(tabMessage).not.toHaveBeenCalled();

  const box = root.querySelector('textarea')!;
  box.value = 'טקסט ערוך';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  const button = sendButton()!;
  // Before the panel is drawn again: only the lock stands between the two.
  button.click();
  button.click();
  await vi.waitFor(() => expect(panel()).toContain(he.askPressed.message));
  expect(sendButton()).toBeNull();
  expect(executeScript).toHaveBeenCalledOnce();
  expect(executeScript.mock.calls[0]![0]).toMatchObject({
    target: { tabId: 7 },
    world: 'MAIN',
    args: ['טקסט ערוך', true],
  });
  expect(tabMessage.mock.calls).toEqual([
    [
      7,
      {
        askSend: {
          id: askMessages()[0]![0].ask.id,
          lecturer: 'מרצה לדוגמה',
          email: 'a@example.com',
          phones: ['', '050-0000000'],
        },
      },
    ],
  ]);
  await vi.waitFor(() => expect(browser.tabs.update).toHaveBeenCalledWith(7, { active: true }));
  const stored = JSON.stringify([
    await browser.storage.local.get(),
    await browser.storage.session.get(),
  ]);
  expect(stored).toContain('askSent');
  for (const secret of ['מרצה לדוגמה', 'a@example.com', '050-0000000', 'טקסט ערוך']) {
    expect(stored).not.toContain(secret);
  }
  // The line about "the previous request" waits until the one just pressed is out of sight.
  expect(root.querySelector('.ask-date')).toBeNull();
});

test.each([
  ['the editor differs', () => executeScript.mockResolvedValue([{ result: 'failed' }]), 'askGone'],
  ['the tab is closed', () => executeScript.mockRejectedValue(new Error('gone')), 'askGone'],
  ['the form differs', () => tabMessage.mockResolvedValue(false), 'askGone'],
  ['the tab gives no answer', () => tabMessage.mockRejectedValue(new Error('x')), 'askUnclear'],
] as const)('ask: when %s', async (_, change, key) => {
  await preparing();
  change();
  await report();
  await vi.waitFor(() => expect(sendButton()).not.toBeNull());
  sendButton()!.click();
  await vi.waitFor(() => expect(panel()).toContain(he[key].message));
  expect(sendButton()).toBeNull();
  expect(tabMessage.mock.calls.length).toBeLessThanOrEqual(1);
  const sent = await browser.storage.local.get('askSent');
  expect(!!sent.askSent).toBe(key === 'askUnclear');
});

test.each([
  ['askNoEmail', { email: '' }],
  ['askNoLecturer', { lecturer: '' }],
  ['askNotEmpty', { result: 'notEmpty' }],
] as const)('ask: %s has no "שליחה"', async (key, fields) => {
  await preparing();
  await report(fields);
  await vi.waitFor(() => expect(panel()).toContain(he[key].message));
  expect(sendButton()).toBeNull();
  expect(root.querySelector('.ask textarea')).toBeNull();
  expect(panel()).toContain(he.askToForm.message);
  expect(root.querySelector('.ask-title')!.textContent).toBe(he.askBlockedTitle.message);

  // "סגירה" closes the panel only: the user may be typing in the form's tab.
  [...root.querySelectorAll<HTMLButtonElement>('.ask button')]
    .find((b) => b.textContent === he.askClose.message)!
    .click();
  await vi.waitFor(() => expect(root.querySelector('.ask')).toBeNull());
  await new Promise((resolve) => setTimeout(resolve));
  expect(tabMessage).not.toHaveBeenCalled();
  expect(browser.tabs.remove).not.toHaveBeenCalled();
});

test('ask: a report after the wait for it still opens the panel', async () => {
  const real = globalThis.setTimeout;
  let waited!: () => Promise<void>;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => Promise<void>, ms?: number) =>
    ms === 12_000 ? (waited = run) : real(run, ms)) as unknown as typeof setTimeout);
  await preparing();
  await vi.waitFor(() => expect(waited).toBeDefined());
  await waited();
  await vi.waitFor(() => expect(panel()).toContain(he.askLoginTab.message));
  expect(browser.tabs.update).toHaveBeenLastCalledWith(7, { active: true });

  await report({ id: 'another' });
  await report();
  await vi.waitFor(() => expect(sendButton()).not.toBeNull());
  expect(executeScript).not.toHaveBeenCalled();
});

test('ask: only its own form is heard, one panel at a time, and an empty message', async () => {
  await preparing();
  await report({ id: 'another' });
  await report({}, { url: 'https://evil.example/', tab: { id: 7 } });
  await report({}, { url: FORM_URL });
  await new Promise((resolve) => setTimeout(resolve));
  expect(sendButton()).toBeNull();
  await report();
  await vi.waitFor(() => expect(sendButton()).not.toBeNull());

  // Another course's button moves to the open panel.
  head(1).click();
  expect(document.activeElement!.textContent).toBe(he.askSendTitle.message);
  expect(askMessages()).toHaveLength(1);

  const box = root.querySelector('textarea')!;
  box.value = '  ';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  sendButton()!.click();
  await vi.waitFor(() => expect(panel()).toContain(he.askEmpty.message));
  expect(executeScript).not.toHaveBeenCalled();

  [...root.querySelectorAll<HTMLButtonElement>('.ask button')]
    .find((b) => b.textContent === he.askCancel.message)!
    .click();
  await vi.waitFor(() => expect(root.querySelector('.ask')).toBeNull());
  expect(document.activeElement).toBe(head());
  expect(tabMessage.mock.calls).toEqual([[7, { askThere: askMessages()[0]![0].ask.id }]]);
  expect(browser.tabs.remove).toHaveBeenCalledWith(7);
});

test('ask: "פניה למרצה" opens the form with no text and no panel', async () => {
  await askPage();
  stubTab();
  root.querySelector<HTMLButtonElement>('.contact-button')!.click();
  await vi.waitFor(() => expect(posted).toHaveLength(1));
  expect(askMessages()).toEqual([[{ ask: { courseId: 1, courseName: 'קורס 1' } }]]);
  await vi.waitFor(() => expect(root.querySelector('.ask')).toBeNull());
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
  expect(root.querySelector('#panel-posts .ask.notice')).not.toBeNull();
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

test('ask: the date of the last "שליחה", not of an old opening', async () => {
  await browser.storage.local.set({
    asked: { 1: 1 },
    askSent: { 2: Date.parse('2027-01-10T08:00:00Z') },
  });
  await askPage();
  await shows(he.askBefore.message);
  expect(root.querySelectorAll('.ask-date')).toHaveLength(1);
  expect(root.querySelector('.course-card > .ask-date bdi')!.textContent).toContain('2027');
});

const shownPanel = () => [...root.querySelectorAll('.panel:not([hidden])')].map((p) => p.id);
const goTo = async (hash: string) => {
  location.hash = hash;
  await vi.waitFor(() => expect(shownPanel()).toEqual([`panel-${hash.split('/')[0]}`]));
};
const tabLink = (hash: string) =>
  root.querySelector<HTMLAnchorElement>(`.tabs a[href="#${hash}"]`)!;

test('tabs: the hash picks one, and an unknown hash gives the tasks', async () => {
  location.hash = 'files';
  await dashboard();
  await vi.waitFor(() => expect(shownPanel()).toEqual(['panel-files']));
  expect(tabLink('files').getAttribute('aria-current')).toBe('page');
  await vi.waitFor(() =>
    expect(document.title).toBe(`${he.tabFiles.message} · ${he.extName.message}`),
  );
  await inTab('files', he.coursesNotLoaded.message);
  // The list of files is loaded once the tab is opened.
  await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith('index'));
  await goTo('posts');
  location.hash = 'nothing';
  await vi.waitFor(() => expect(shownPanel()).toEqual(['panel-tasks']));
  expect(root.querySelectorAll('.tabs [aria-current]')).toHaveLength(1);
});

test('"רענון" loads the files too, and an open page updates by itself', async () => {
  vi.useFakeTimers({ now: TODAY, toFake: ['Date', 'setInterval', 'clearInterval'] });
  const asked = (what: string) => sendMessage.mock.calls.filter(([m]) => m === what).length;
  const hidden = (value: boolean) =>
    Object.defineProperty(document, 'hidden', { value, configurable: true });
  try {
    await dashboard();
    await shows(he.notLoggedIn.message);
    expect(asked('index')).toBe(0);
    root.querySelector<HTMLElement>('.refresh')!.click();
    await vi.waitFor(() => expect(asked('index')).toBe(1));
    expect([asked('tracker'), asked('refresh')]).toEqual([2, 2]);
    // Not before the time the user picked (30 minutes), and not behind another tab.
    vi.advanceTimersByTime(29 * 60_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    hidden(true);
    vi.advanceTimersByTime(5 * 60_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked('tracker')).toBe(2);
    hidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(asked('tracker')).toBe(3));
    expect(asked('refresh')).toBe(3);
  } finally {
    Reflect.deleteProperty(document, 'hidden');
    vi.useRealTimers();
  }
});

test('tabs: the files are not loaded for another tab', async () => {
  await dashboard();
  await shows(he.notLoggedIn.message);
  expect(sendMessage).not.toHaveBeenCalledWith('index');
});

test.each([
  ['next', 'tasks', 'topicAll'],
  ['courses', 'tasks', 'topicAll'],
  ['new', 'posts', 'topicAll'],
  ['posts/nothing', 'posts', 'topicAll'],
  ['posts/grades', 'posts', 'topicGrades'],
  ['tests/grades', 'tests', 'testsGrades'],
  ['tests/exams', 'tests', 'testsExams'],
  ['tests/nothing', 'tests', 'topicAll'],
] as const)('tabs: the address #%s opens %s', async (hash, tab, topic) => {
  location.hash = hash;
  await dashboard();
  await vi.waitFor(() => expect(shownPanel()).toEqual([`panel-${tab}`]));
  await vi.waitFor(() =>
    expect(
      panelOf(tab).querySelector('.chip[aria-current=true]')?.firstChild!.textContent ?? 'none',
    ).toBe(tab === 'tasks' ? 'none' : he[topic].message),
  );
});

test('tabs: a link inside a panel moves focus to the new panel, a tab link keeps it', async () => {
  await withCourses([course(1, { posts: [] })]);
  const graded = await element<HTMLAnchorElement>('#panel-tasks a[href="#tests/grades"]');
  graded.focus();
  await goTo('tests');
  await focused('#panel-tests');
  tabLink('posts').focus();
  await goTo('posts');
  expect(document.activeElement).toBe(tabLink('posts'));
  // A topic filter is not another tab: focus stays on it.
  const filter = root.querySelector<HTMLAnchorElement>('.chip[href="#posts/grades"]')!;
  filter.focus();
  await goTo('posts/grades');
  await vi.waitFor(() => expect(filter.getAttribute('aria-current')).toBe('true'));
  expect(document.activeElement).toBe(filter);
});

test('tabs: typed values survive a switch, and the error is on every tab', async () => {
  await dashboard();
  await shows(he.notLoggedIn.message);
  await goTo('tests');
  await element('.needed input');
  type('80');
  for (const hash of ['tasks', 'posts', 'files', 'week', 'tests']) {
    await goTo(hash);
    const alert = [...root.querySelectorAll('[role=alert]')].find((a) =>
      a.textContent!.includes(he.notLoggedIn.message),
    )!;
    expect(alert.closest('.panel')).toBeNull();
  }
  expect(fields()[0]!.value).toBe('80');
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
  await vi.waitFor(() => expect(links()).toEqual(['#week', '#tests']));
  expect(root.querySelector('.alerts a')!.getAttribute('aria-label')).toBe(
    `${he.alertDetails.message}: ${he.tabWeek.message}`,
  );
  await goTo('week');
  await vi.waitFor(() => expect(links()).toEqual(['#tests']));
  await goTo('tests');
  await vi.waitFor(() => expect(links()).toEqual(['#week']));
});

test('short names are shown, with the full name one hover away', async () => {
  const full = '2027 א מבוא לניהול כהן דנה';
  await browser.storage.local.set({
    exams: { items: [examAt(0)].map((e) => ({ ...e, course: 'מבוא לניהול' })), readAt: 1 },
  });
  await withCourses([{ id: 1, name: full, activities: [], posts: [post(5)] }]);
  await vi.waitFor(() => {
    const name = panelOf('posts').querySelector('.course-card h2')!;
    expect(name.textContent).toBe('מבוא לניהול');
    expect(name.getAttribute('title')).toBe(full);
  });
  // Only the screen is shortened.
  const { tracker } = await browser.storage.local.get('tracker');
  expect(JSON.stringify(tracker)).not.toContain('fullName');
});

test('settings page disconnects מידע-נט, or offers to connect', async () => {
  const removeAccess = vi.fn().mockResolvedValue(true);
  Object.assign(browser.permissions, { remove: removeAccess });
  Object.assign(browser.scripting, {
    unregisterContentScripts: vi.fn().mockResolvedValue(undefined),
  });
  await browser.storage.local.set({ tests: { tests: [], readAt: 1 }, scores: {} });
  render(<Options />, root);
  await shows(he.yedionConnected.message);
  const disconnect = root.querySelector<HTMLButtonElement>('button.danger')!;
  expect(disconnect.getAttribute('aria-describedby')).toBe('yedion-deletes');
  // Asked first. "Cancel" and Escape give the button, and the focus, back.
  const named = (text: string) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent === text)!;
  const onButton = (text: string) =>
    vi.waitFor(() => expect(document.activeElement).toBe(named(text)));
  disconnect.click();
  await onButton(he.cancel.message);
  expect(root.textContent).toContain(he.yedionAsk.message);
  named(he.cancel.message).click();
  await onButton(he.testsDisconnect.message);
  named(he.testsDisconnect.message).click();
  await onButton(he.cancel.message);
  named(he.cancel.message).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  await onButton(he.testsDisconnect.message);
  expect(removeAccess).not.toHaveBeenCalled();
  named(he.testsDisconnect.message).click();
  await onButton(he.cancel.message);
  contains.mockResolvedValue(false);
  named(he.testsDisconnect.message).click();
  await vi.waitFor(() => expect(removeAccess).toHaveBeenCalled());
  expect(await browser.storage.local.get(['tests', 'scores'])).toEqual({});

  render(null, root);
  render(<Options />, root);
  await shows(he.yedionFor.message);
  expect(root.querySelector('button.danger')).toBeNull();
});

const calendar = () => root.querySelector('.calendar')!;
const calText = () => calendar().textContent!;
const boxes = (group: 'tasks' | 'exams') => [
  ...calendar().querySelectorAll<HTMLInputElement>(`ul[aria-labelledby=cal-${group}] input`),
];
const all = () => calendar().querySelector<HTMLInputElement>('.cal-all input')!;
const save = () => calendar().querySelector<HTMLButtonElement>('button.cal-save')!;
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
  const tracker = { baseUrl: cache.baseUrl, fetchedAt: 1, courses: [] };
  await next({ cache }, { ok: true, cache, tracker });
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

  sendMessage.mockResolvedValue({ ok: true, cache: homework(1, 2, 3), tracker });
  [...root.querySelectorAll('button')].find((b) => b.textContent === he.refresh.message)!.click();
  await vi.waitFor(() =>
    expect(boxes('tasks').map((b) => b.checked)).toEqual([false, false, true]),
  );
  vi.mocked(Date.now).mockRestore();
});

test('calendar: no download while loading', async () => {
  sendMessage.mockReturnValue(new Promise(() => {}));
  const baseUrl = 'https://moodle.example.ac.il';
  await next({ cache: homework(1), tracker: { baseUrl, fetchedAt: 1, courses: [] } });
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
  ['never read', undefined, ['calLoadExams']],
  ['unreadable', saved([], { unreadable: true }), ['nextUnreadable', 'calLoadExams']],
  ['all passed', saved([examAt(TODAY - 72 * hour)]), ['nextExamsPast', 'calLoadExams']],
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

const titles = (tab: string) =>
  [...panelOf(tab).querySelectorAll('.colhead span')].map((span) => span.textContent);
/** The three columns of every row, as text. */
const cells = (tab: string, part = '') =>
  [...panelOf(tab).querySelectorAll(`${part} .row`)].map((row) =>
    [...row.children].slice(0, 3).map((cell) => cell.textContent),
  );

test('column titles only over a tab with blocks, and no topic title when one is chosen', async () => {
  await withCourses([course(1, { posts: [post(1, 1000)] })]);
  await vi.waitFor(() => expect(titles('posts')).not.toEqual([]));
  const col = he.type_course.message;
  expect(titles('posts')).toEqual([
    col,
    he.colPost.message,
    he.colTopic.message,
    he.colPosted.message,
  ]);
  expect(titles('tasks')).toEqual([]);
  expect(titles('files')).toEqual([]);
  expect(panelOf('posts').querySelector('.colhead')!.getAttribute('aria-hidden')).toBe('true');
  panelOf('posts').querySelectorAll<HTMLAnchorElement>('.topics a')[2]!.click();
  await vi.waitFor(() => expect(titles('posts')[2]).not.toBe(he.colTopic.message));
  expect(['', undefined]).toContain(titles('posts')[2]);
});

test('tests tab: exams, results and graded work under their titles', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  const activities = [
    { id: 1, kind: 'assign', title: 'עבודה', url: 'https://x/a', grade: '9', due: TODAY },
  ];
  const test = { lecturer: '', sitting: '', solution: false, notebook: true, key: 'a' };
  await browser.storage.local.set({
    exams: saved([examAt(TODAY + 240 * hour)]),
    tests: {
      readAt: TODAY,
      tests: [
        { ...test, course: 'קורס במבחן', name: 'בוחן אמצע', grade: 'טרם', appealBy: '1/2/2027' },
      ],
    },
  });
  await withCourses([course(1, { activities })]);
  await vi.waitFor(() => expect(cells('tests', '.tasks-part')).toHaveLength(1));
  expect(titles('tests')).toEqual([
    he.type_course.message,
    he.colName.message,
    he.colDate.message,
    he.colGrade.message,
  ]);
  const [exam, result] = cells('tests', '.tests-part');
  expect(exam![1]).toContain(`${he.colDate.message}: `);
  expect(exam![1]).toContain('בעוד 10 ימים');
  expect(exam![2]).toBe('');
  expect(result![1]).toBe(`${he.columnAppealBy.message}1/2/2027`);
  expect(result![2]).toBe(`${he.columnGrade.message}: טרם${he.fileNotebook.message}`);
  const [work] = cells('tests', '.tasks-part');
  expect(work![1]).toContain('10');
  expect(work![2]).toBe(`${he.columnGrade.message}: 9`);
  vi.mocked(Date.now).mockRestore();
});

test('files: a file without a section has its own counted heading', async () => {
  const file = (id: number, section?: string) => ({
    id,
    name: `קובץ ${id}`,
    module: 'resource',
    url: `https://moodle.example.ac.il/mod/resource/view.php?id=${id}`,
    section,
  });
  const searchIndex = {
    baseUrl: 'https://moodle.example.ac.il',
    at: 1,
    courses: [{ id: 1, name: 'קורס 1', items: [file(1, 'קבצי מרצה'), file(2)] }],
  };
  await browser.storage.local.set({ searchIndex });
  sendMessage.mockResolvedValue({ ok: false, error: 'NETWORK' });
  await withCourses([course(1, {})], true);
  await vi.waitFor(() =>
    expect([...panelOf('files').querySelectorAll('.sect h3')].map((h) => h.textContent)).toEqual([
      'קבצי מרצה (1)',
      `${he.filesOther.message} (1)`,
    ]),
  );
  expect(cells('files', '.sect')[1]).toEqual([
    'קובץ 2',
    '',
    `${he.hide.message}${he.type_resource.message}`,
  ]);
});

const zoomItem = {
  id: 5,
  kind: 'meeting',
  title: 'מפגש',
  course: { id: 1, name: 'קורס' },
  at: TODAY + 2 * hour,
  durationMs: hour,
  actionable: true,
  url: 'https://moodle.example.ac.il/mod/zoom/view.php?id=5',
};
const zoom = {
  cache: { baseUrl: 'https://moodle.example.ac.il', items: [zoomItem], fetchedAt: TODAY },
};

test.each([
  ['with a Zoom meeting', zoom, true],
  ['with nothing', {}, false],
] as const)('week: timetable not loaded %s, then it arrives', async (_, storage, has) => {
  await next(storage);
  await says('week', 'weekMissing');
  expect(panelOf('week').querySelector('.box .button')).not.toBeNull();
  if (has) {
    await says('week', 'weekZoomOnly');
    expect(line()).toContain(he.lineZoom.message);
    expect(line()).not.toContain('· Zoom');
  } else {
    silent('week', 'weekZoomOnly');
    expect(line()).toContain(`${he.nextLesson.message}${he.lessonWaits.message}`);
  }
  expect(line()).toContain(`${he.nextExam.message}${he.examWaits.message}`);
  await browser.storage.local.set({ lessons: saved([lessonAt(TODAY + 24 * hour)]) });
  await inTab('week', '101');
  silent('week', 'weekMissing', 'weekZoomOnly');
  vi.mocked(Date.now).mockRestore();
});

test('week: not connected heads the Zoom meetings, and the line says nothing of מידע-נט', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await next(zoom);
  await says('week', 'weekZoomOnly');
  expect(line()).not.toContain(he.lessonWaits.message);
  vi.mocked(Date.now).mockRestore();
});

const PANEL_BASE = 'https://moodle.example.ac.il';
const MINUTE = 60_000;
const panelCache = (ids: number[], at = TODAY + 50 * 60_000) => ({
  baseUrl: PANEL_BASE,
  fetchedAt: Date.now(),
  items: ids.map((id) => popupItem(id, at)),
  courses: [{ id: 1, name: 'קורס' }],
});
const refreshes = () => sendMessage.mock.calls.filter(([m]) => m === 'refresh').length;
const refreshButton = () => root.querySelector<HTMLButtonElement>('button.refresh')!;

async function openPanelPage(panel = true) {
  vi.useFakeTimers({ now: TODAY, toFake: ['Date', 'setInterval', 'clearInterval'] });
  await browser.storage.local.set({ baseUrl: PANEL_BASE, cache: panelCache([1]) });
  render(<App panel={panel} />, root);
  await shows(he.notLoggedIn.message);
  await vi.waitFor(() => expect(popupRow(1)).toBeDefined());
  await vi.waitFor(() => expect(refreshButton().disabled).toBe(false));
  // The listener and the timer are set up in an effect.
  await new Promise((resolve) => setTimeout(resolve, 50));
}
const minutes = async (n: number) => {
  await vi.advanceTimersByTimeAsync(n * MINUTE);
  await new Promise((resolve) => setTimeout(resolve, 20));
};
afterEach(() => void vi.useRealTimers());

test('the panel shows the list and the dashboard link only; the popup has it all', async () => {
  await openPanelPage();
  const has = () =>
    ['.dashboard-link', '.open-panel', '.quick', '.courses'].map((s) => !!root.querySelector(s));
  expect(has()).toEqual([true, false, false, false]);
  render(null, root);
  render(<App />, root);
  await vi.waitFor(() => expect(has()).toEqual([true, true, true, true]));
  expect(
    [...root.querySelectorAll('.dashboard-link, .open-panel, .quick, .courses')].map(
      (e) => e.classList[0],
    ),
  ).toEqual(['dashboard-link', 'open-panel', 'quick', 'courses']);
});

test('the panel follows a new saved list and drops the old error', async () => {
  await openPanelPage();
  popupRow(1).closest<HTMLElement>('a')!.focus();
  await browser.storage.local.set({ cache: panelCache([1, 2]) });
  await vi.waitFor(() => expect(popupRow(2)).toBeDefined());
  await vi.waitFor(() => expect(root.textContent).not.toContain(he.notLoggedIn.message));
  expect(document.activeElement).toBe(popupRow(1));
});

test('the panel redraws every minute and refreshes after 35, quietly and once', async () => {
  await openPanelPage();
  const left = () => popupRow(1).querySelector('b')!.nextElementSibling!.textContent;
  const before = left();
  const notice = root.querySelector('[role=alert]');
  popupRow(1).closest<HTMLElement>('a')!.focus();
  await minutes(34);
  expect(left()).not.toBe(before);
  expect(refreshes()).toBe(1);
  let finish!: (value: unknown) => void;
  sendMessage.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  await minutes(1);
  expect(refreshes()).toBe(2);
  expect(refreshButton().disabled).toBe(false);
  finish({ ok: false, error: 'NOT_LOGGED_IN' });
  // A failure waits another 35 minutes.
  await minutes(1);
  expect(refreshes()).toBe(2);
  expect(root.querySelector('[role=alert]')).toBe(notice);
  expect(document.activeElement).toBe(popupRow(1));
});

test('a new saved list counts as an attempt; closing the panel stops everything', async () => {
  const remove = vi.spyOn(browser.storage.onChanged, 'removeListener');
  await openPanelPage();
  await minutes(20);
  await browser.storage.local.set({ cache: panelCache([1, 2]) });
  await minutes(34);
  expect(refreshes()).toBe(1);
  // The list arrived between two ticks, so it takes the tick after the 35th minute.
  await minutes(2);
  expect(refreshes()).toBe(2);
  const removed = remove.mock.calls.length;
  render(null, root);
  await vi.waitFor(() => expect(remove.mock.calls.length).toBeGreaterThan(removed));
  expect(vi.getTimerCount()).toBe(0);
});

test('the popup does not refresh by itself', async () => {
  await openPanelPage(false);
  await minutes(40);
  expect(refreshes()).toBe(1);
});

test.each([
  ['closes once the panel opened', true],
  ['stays and says so when the panel did not open', false],
])('popup %s', async (_, works) => {
  const open = vi.fn(() => (works ? Promise.resolve() : Promise.reject(new Error('no'))));
  Object.assign(browser, { sidePanel: { open }, windows: { WINDOW_ID_CURRENT: -2 } });
  const close = vi.spyOn(window, 'close').mockImplementation(() => {});
  await openPanelPage(false);
  root.querySelector<HTMLButtonElement>('.open-panel')!.click();
  expect(open).toHaveBeenCalledWith({ windowId: -2 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(close).toHaveBeenCalledTimes(works ? 1 : 0);
  expect(root.textContent!.includes(he.openPanelFailed.message)).toBe(!works);
  close.mockRestore();
});

test('the panel waits the chosen time plus 5 minutes, and follows a change', async () => {
  await browser.storage.local.set({ checkMinutes: 60 });
  await openPanelPage();
  await minutes(35);
  expect(refreshes()).toBe(1);
  await minutes(31);
  expect(refreshes()).toBe(2);
  await browser.storage.local.set({ checkMinutes: 15 });
  await minutes(21);
  expect(refreshes()).toBe(3);
});

test.each([
  [{}, '30'],
  [{ checkMinutes: 180 }, '180'],
])('settings page: how often, with %j saved', async (saved, value) => {
  await browser.storage.local.set({ baseUrl: PANEL_BASE, ...saved });
  render(<Options />, root);
  const select = () => root.querySelector<HTMLSelectElement>('select[aria-describedby]')!;
  await vi.waitFor(() => expect(select()?.disabled).toBe(false));
  expect(select().value).toBe(value);
  select().value = '15';
  select().dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(async () =>
    expect(await browser.storage.local.get('checkMinutes')).toEqual({ checkMinutes: 15 }),
  );
});

test('settings page: no "how often" before setup', async () => {
  render(<Options />, root);
  await shows(he.reminderLead.message);
  expect(root.textContent).not.toContain(he.checkEvery.message);
});

/** `n` tasks, `other` of them of a second course, the first of those due in `hours`. */
const tasks = (n: number, other: number, hours = 100) =>
  Array.from({ length: n }, (_, i) => {
    const second = i < other;
    const at = TODAY + (second && i === 0 ? hours : 100 + i) * 3_600_000;
    return popupItem(i + 1, at, second ? { course: { id: 2, name: 'אחר' } } : {});
  });
const extras = [
  popupItem(50, TODAY - 3_600_000, { actionable: false }),
  popupItem(51, TODAY + 3_600_000, { kind: 'meeting', durationMs: 1 }),
];
async function popupWith(items: object[]) {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  const cache = { baseUrl: PANEL_BASE, fetchedAt: TODAY, items };
  await browser.storage.local.set({ baseUrl: PANEL_BASE, cache });
  sendMessage.mockResolvedValue({ ok: true, cache });
  render(<App />, root);
  await vi.waitFor(() => expect(popupRow(1)).toBeDefined());
}
const filterSelect = () => root.querySelector<HTMLSelectElement>('.filter select');
const choose = async (value: string) => {
  filterSelect()!.value = value;
  filterSelect()!.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 20));
};
const rowCount = () => root.querySelectorAll('a.item').length;

test.each([
  ['7 tasks', tasks(7, 2)],
  ['8 tasks of one course', tasks(8, 0)],
])('no course filter with %s', async (_, items) => {
  await popupWith([...items, ...extras]);
  expect(filterSelect()).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test('the filter keeps one course, tells what it left out, and clears', async () => {
  await popupWith([...tasks(9, 2, 5), ...extras]);
  expect([...filterSelect()!.options].map((o) => o.textContent)).toEqual([
    he.filterAll.message,
    'אחר (2)',
    'קורס לדוגמה כהן דנה (7)',
  ]);
  const status = () => root.querySelector('.filter + [role=status]')!;
  expect([status().textContent, status().className]).toEqual(['', '']);
  await choose('2');
  // The two tasks and the Zoom meeting of the other course; its closed task is gone.
  expect(rowCount()).toBe(3);
  expect(root.querySelector('details')).toBeNull();
  expect(status().textContent).toContain(`${he.filterHidden.message} 7`);
  expect(status().textContent).not.toContain(he.filterUrgent.message);
  await choose('1');
  expect(status().textContent).toContain(he.filterUrgent.message);
  expect(root.querySelector('details')).not.toBeNull();
  status().querySelector('button')!.click();
  await vi.waitFor(() => expect(rowCount()).toBe(11));
  expect(document.activeElement).toBe(filterSelect());
  vi.mocked(Date.now).mockRestore();
});

test('the filter stays below 8 while chosen, and lets go when its course is done', async () => {
  await popupWith(tasks(8, 2));
  await choose('2');
  const answer = async (items: object[]) => {
    const cache = { baseUrl: PANEL_BASE, fetchedAt: TODAY, items };
    sendMessage.mockResolvedValue({ ok: true, cache });
    refreshButton().click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  };
  await answer(tasks(5, 2));
  expect(filterSelect()!.value).toBe('2');
  root.querySelector<HTMLButtonElement>('.filter + [role=status] button')!.click();
  await vi.waitFor(() => expect(filterSelect()).toBeNull());
  expect(document.activeElement).toBe(refreshButton());
  await answer(tasks(8, 2));
  await choose('2');
  await answer(tasks(8, 0));
  expect(filterSelect()).toBeNull();
  expect(rowCount()).toBe(8);
  expect(root.textContent).not.toContain(he.noOpenHomework.message);
  // Only the chosen course is left, so nothing is hidden any more.
  await answer(tasks(8, 2));
  await choose('2');
  await answer(tasks(2, 2));
  expect(filterSelect()).toBeNull();
  expect(root.textContent).not.toContain(he.filterHidden.message);
  vi.mocked(Date.now).mockRestore();
});

const hrefs = () => [...root.querySelectorAll('.now a')].map((a) => a.getAttribute('href'));
const hhmm = (at: number) =>
  new Intl.DateTimeFormat(he.locale.message, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jerusalem',
  }).format(at);

test('line: hours of the lesson and the exam, and a late mark with no next task', async () => {
  const cache = { ...homework(), items: [{ ...task(1), at: TODAY - hour }] };
  const tracker = { baseUrl: cache.baseUrl, fetchedAt: TODAY, courses: [] };
  const lesson = lessonAt(TODAY + 24 * hour);
  const exam = examAt(TODAY + 72 * hour + 30 * 60_000);
  await next(
    { cache, lessons: saved([lesson]), exams: saved([exam]) },
    { ok: true, cache, tracker },
  );
  // The late mark, and the card's own link, which has no task to lead to.
  await vi.waitFor(() => expect(hrefs()).toEqual(['#tasks/1', '#tasks', '#week', '#tests/exams']));
  expect(line()).toContain(`מחר, ${hhmm(lesson.start)}`);
  expect(root.querySelector('.now .exam .date')!.textContent).toContain(hhmm(exam.start));
  expect(root.querySelector('.now a .pill.bad')).not.toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test('line: an untimed exam has no hour, and the task link is beside the late one', async () => {
  const cache = { ...homework(), items: [task(5), { ...task(1), at: TODAY - hour }] };
  const tracker = { baseUrl: cache.baseUrl, fetchedAt: TODAY, courses: [] };
  const exam = { ...examAt(TODAY + 72 * hour), timed: false };
  await next({ cache, exams: saved([exam]) }, { ok: true, cache, tracker });
  await vi.waitFor(() => expect(hrefs()).toContain('#tests/exams'));
  await vi.waitFor(() => expect(hrefs()).toContain(cache.items[0]!.url));
  expect(root.querySelector('.now a[href="#tests/exams"]')!.textContent).not.toContain(':0');
  expect(root.querySelector('.now a a')).toBeNull();
  const link = root.querySelector('.now a[target=_blank]')!;
  expect(link.getAttribute('title')).toBe('מטלה 5');
  expect(link.getAttribute('rel')).toBe('noreferrer');
  expect(link.textContent).not.toContain(he.lineOverdue.message);
  vi.mocked(Date.now).mockRestore();
});

const rooms = () => [...root.querySelectorAll('.rooms')].map((p) => p.textContent);
const where = () =>
  [...panelOf('tests').querySelectorAll('.row .sub')].filter((s) =>
    s.textContent!.startsWith(he.nextWhere.message),
  ).length;
const calWhere = () =>
  [...calendar().querySelectorAll('ul[aria-labelledby=cal-exams] li')].filter((li) =>
    li.textContent!.includes(he.examNoRoom.message),
  ).length;

test.each([
  ['no rooms: said once', ['', 'טרם נקבע', ''], [240, 260, 280], true, 0, 0],
  ['no rooms, one soon: it says so too', ['', ''], [48, 260], true, 1, 1],
  ['one known room: every row', ['', '101'], [240, 260], false, 2, 1],
  ['one exam ahead, one past: its row', ['', ''], [240, -90], false, 1, 1],
] as const)('rooms, %s', async (_, list, hours, once, rows, calRows) => {
  const exams = saved(
    list.map((room, i) => ({ ...examAt(TODAY + hours[i]! * hour), room, sitting: String(i) })),
  );
  await next({ exams });
  await vi.waitFor(() =>
    expect(panelOf('tests').querySelectorAll('.exam-date').length).toBeGreaterThan(0),
  );
  await vi.waitFor(() => expect(boxes('exams').length).toBeGreaterThan(0));
  // In the tab and in the calendar file's preview.
  expect(rooms()).toEqual(once ? [he.examNoRooms.message, he.examNoRooms.message] : []);
  expect(where()).toBe(rows);
  expect(calWhere()).toBe(calRows);
  vi.mocked(Date.now).mockRestore();
});

test('all graded homework of a course is under one heading', async () => {
  const old = (id: number, extra: object) => ({
    id,
    kind: 'assign',
    title: `מטלה ${id}`,
    url: `https://moodle.example.ac.il/mod/assign/view.php?id=${id}`,
    ...extra,
  });
  const graded = [1, 2, 3, 4, 5].map((id) => old(id, { grade: '9' }));
  await withCourses([course(1, { activities: [...graded, old(9, {})] })]);
  await inTab('tasks', he.tasksOther.message);
  await vi.waitFor(() => expect(panelOf('tests').querySelectorAll('.row')).toHaveLength(5));
  expect(panelOf('tests').querySelectorAll('.tasks-part h3')).toHaveLength(1);
  vi.mocked(Date.now).mockRestore?.();
});

test('popup: a Zoom row that only names its course shows the short name once', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  const full = 'קורס קורס לדוגמה, סימסטר א\' תשפ"ז, מרצה: דנה כהן';
  const extra = 'קורס קורס לדוגמה - תגבור';
  const at = Date.now() + 86_400_000;
  const meeting = (id: number, title: string) =>
    popupItem(id, at + id, { kind: 'meeting', title, course: { id: 1, name: 'קורס לדוגמה' } });
  for (const [title, short] of [
    [full, true],
    [extra, false],
  ] as const) {
    render(null, root);
    const cache = { baseUrl: PANEL_BASE, fetchedAt: Date.now(), items: [meeting(1, title)] };
    await browser.storage.local.set({ baseUrl: PANEL_BASE, cache });
    render(<App />, root);
    await vi.waitFor(() => expect(root.querySelector('a.item')).not.toBeNull());
    const row = root.querySelector('a.item')!;
    expect(row.querySelector('b')!.textContent).toBe(short ? 'קורס לדוגמה' : title);
    expect(row.querySelector('.muted')!.textContent!.includes('קורס לדוגמה ·')).toBe(!short);
    expect(row.getAttribute('title')).toBe(short ? title : 'קורס לדוגמה');
  }
});

test('the settings button: once in the popup, not in the panel, last in the dashboard header', async () => {
  const open = vi.fn();
  Object.assign(browser.runtime, { openOptionsPage: open });
  const settings = () => [...root.querySelectorAll<HTMLButtonElement>('button.quiet')];
  await openPanelPage(false);
  expect(settings().map((b) => b.textContent)).toEqual([he.settingsPageTitle.message]);
  settings()[0]!.click();
  expect(open).toHaveBeenCalledOnce();
  render(null, root);
  render(<App panel />, root);
  await vi.waitFor(() => expect(popupRow(1)).toBeDefined());
  expect(settings()).toEqual([]);
  render(null, root);
  sendMessage.mockResolvedValue({ ok: false, error: 'NO_PERMISSION' });
  render(<App />, root);
  await shows(he.openSettings.message);
  expect(settings()).toEqual([]);
  render(null, root);
  render(<Dashboard />, root);
  await shows(he.tabWeek.message);
  await vi.waitFor(() =>
    expect(root.querySelector('header')!.lastElementChild!.textContent).toBe(
      he.settingsPageTitle.message,
    ),
  );
});

const postNames = () =>
  [...panelOf('posts').querySelectorAll('.row .title')].map((e) => e.textContent);
const todayMark = () => root.querySelector('.tabs a[href="#posts"] .is-today');

test('posts: nothing moves after Seen, and the mark of today stays', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  const old = (id: number) => ({ id, title: `ישנה ${id}`, at: TODAY - id * hour });
  const posts = [
    ...[1, 2, 3, 4].map(old),
    // Four new ones: the fourth is in sight only because it is new.
    ...[9, 10, 11, 12].map((id) => ({ id, title: `שנוספה ${id}`, at: TODAY - 100 * id * hour })),
    { id: 8, title: 'מרתון היום', at: TODAY - hour / 2 },
  ];
  const seen = {
    baseUrl: 'https://moodle.example.ac.il',
    courses: { 1: { since: 0, baseline: {} } },
  };
  await browser.storage.local.set({ seen });
  const changes = {
    at: 1,
    files: [],
    posts: [9, 10, 11, 12].map((id) => ({ id, title: `שנוספה ${id}`, url: 'https://x/p' })),
  };
  // The second course has the newest message of all, and nothing new.
  const other = { id: 20, title: 'אחרת', at: TODAY };
  await withCourses([
    course(1, { posts, changes }),
    course(2, { posts: [other], changes: { at: 1, files: [], posts: [] } }),
  ]);
  await vi.waitFor(() => expect(marks()).toHaveLength(4));
  const folded = () =>
    [...panelOf('posts').querySelectorAll('.part .title')].map((e) => e.textContent);
  const before = postNames();
  expect(before.slice(0, 2)).toEqual(['מרתון היום', 'שנוספה 9']);
  expect(before.at(-1)).toBe('אחרת');
  const older = folded();
  // In sight, above the fold, although they are the oldest.
  expect(older.join()).not.toContain('שנוספה');
  expect(todayMark()!.textContent).toBe(he.group_today.message);
  expect(todayMark()!.querySelector('.icon')!.getAttribute('aria-hidden')).toBe('true');
  // Bold: today's marathon and what is new, and it stays so after Seen.
  const bold = () =>
    [...panelOf('posts').querySelectorAll('.row .title:not(.plain)')].map((e) => e.textContent);
  const boldBefore = bold();
  expect(boldBefore.sort()).toEqual(
    ['מרתון היום', ...[9, 10, 11, 12].map((id) => `שנוספה ${id}`)].sort(),
  );
  button()!.click();
  await vi.waitFor(() => expect(marks()).toHaveLength(0));
  expect(postNames()).toEqual(before);
  expect(folded()).toEqual(older);
  expect(bold().sort()).toEqual(boldBefore);
  expect(todayMark()).not.toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test('posts: no mark of today without an event today', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  await withCourses([course(1, { posts: [{ id: 1, title: 'מרתון מחר', at: TODAY }] })]);
  await inTab('posts', 'מרתון מחר');
  expect(todayMark()).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

const fileList = () => panelOf('files').querySelector<HTMLElement>('.files-list')!;
const hits = () => panelOf('files').querySelector('.search-results');
const query = (text: string) => {
  const input = panelOf('files').querySelector<HTMLInputElement>('#q')!;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

test('search: the hits stand in for the files, a course once, and Enter opens nothing', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const url = `${baseUrl}/mod/resource/view.php`;
  const item = (id: number, name: string) => ({
    id,
    name,
    module: 'resource',
    section: 'שבוע 1',
    url: `${url}?id=${id}`,
  });
  const index = {
    baseUrl,
    at: Date.now(),
    courses: [
      { id: 1, name: 'אלגברה', items: [item(1, 'דף')] },
      { id: 2, name: 'פיזיקה', items: [item(2, 'אלגברה לפיזיקאים')] },
      // Nothing in it, so only its name can be found.
      { id: 3, name: 'כימיה', items: [] },
    ],
  };
  await browser.storage.local.set({ searchIndex: index, hidden: { [baseUrl]: [2] } });
  await withCourses([course(1, {}), course(2, {})]);
  await vi.waitFor(() => expect(panelOf('files').querySelector('details')).not.toBeNull());
  const fold = panelOf('files').querySelector('details')!;
  fold.open = true;
  const hiddenBox = () => panelOf('files').querySelector('.show-hidden');
  expect(hiddenBox()).not.toBeNull();

  query('א');
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fileList().hidden).toBe(false);
  expect(hits()).toBeNull();

  query('אלגברה');
  await vi.waitFor(() => expect(hits()).not.toBeNull());
  expect(fileList().hidden).toBe(true);
  expect(hiddenBox()).toBeNull();
  // Its name and its file both match: one block. A hidden file is still found.
  expect([...hits()!.querySelectorAll('.group h2')].map((h) => h.textContent)).toEqual([
    'אלגברה',
    'פיזיקה',
  ]);
  const [algebra] = hits()!.querySelectorAll('.group');
  expect(algebra!.querySelector('.line')!.textContent).toBe(he.searchCourseHit.message);
  expect(hits()!.querySelector('.colhead')).not.toBeNull();
  expect(algebra!.querySelector('h2 a')!.getAttribute('href')).toContain('course/view.php?id=1');
  expect(hits()!.textContent).toContain('אלגברה לפיזיקאים');
  expect(hits()!.querySelector('.star, .hide')).toBeNull();
  const opened = vi.fn();
  hits()!.addEventListener('click', opened);
  panelOf('files')
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(hits()!.querySelector('.row a'));
  expect(opened).not.toHaveBeenCalled();

  // Only the course's name: there is no row, so its heading takes the focus.
  query('כימיה');
  await vi.waitFor(() =>
    expect([...hits()!.querySelectorAll('.group h2')].map((h) => h.textContent)).toEqual(['כימיה']),
  );
  expect(hits()!.querySelector('.row')).toBeNull();
  expect(hits()!.querySelector('.colhead')).toBeNull();
  // Only a מידע-נט screen: its row has no columns either.
  query('כרטסת');
  await vi.waitFor(() => expect(hits()!.textContent).toContain('כרטסת כספית'));
  expect(hits()!.querySelector('.colhead')).toBeNull();
  query('כימיה');
  await vi.waitFor(() => expect(hits()!.querySelector('h2 a')).not.toBeNull());
  panelOf('files')
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(hits()!.querySelector('h2 a'));
  query('');
  await vi.waitFor(() => expect(fileList().hidden).toBe(false));
  expect(panelOf('files').querySelector('details')).toBe(fold);
  expect(fold.open).toBe(true);
});

const chips = () => [...panelOf('tests').querySelectorAll('.bar .chip')].map((c) => c.textContent);
const testRows = () =>
  [...panelOf('tests').querySelectorAll('.row .title')].map((e) => e.textContent);
const view = async (name: string) => {
  location.hash = name ? `tests/${name}` : 'tests';
  const id = name ? `[href="#tests/${name}"]` : '[href="#tests"]';
  await vi.waitFor(() =>
    expect(panelOf('tests').querySelector(`.chip${id}`)!.getAttribute('aria-current')).toBe('true'),
  );
};

test('tests filters: rows, counts, hints, the room line and the typed numbers', async () => {
  const work = { id: 1, kind: 'assign', title: 'עבודה', url: 'https://x/a', grade: '9', due: 1 };
  const test = { lecturer: '', sitting: 'א', solution: false, notebook: true, appealBy: '' };
  const exam = (type: string, days: number) => ({ ...examAt(TODAY + days * 24 * hour), type });
  await next({ exams: saved([exam('מבחן', 10), exam('מועד נוסף', 20)]) });
  await browser.storage.local.set({
    tests: {
      readAt: TODAY,
      tests: [{ ...test, course: 'קורס במבחן', name: 'מבחן', grade: 'טרם', key: 'a' }],
    },
    tracker: {
      baseUrl: 'https://moodle.example.ac.il',
      fetchedAt: 1,
      courses: [course(1, { activities: [work] })],
    },
  });
  render(null, root);
  location.hash = '';
  render(<Dashboard />, root);
  await inTab('tests', 'עבודה');
  await inTab('tests', 'מועד נוסף');
  // No numbers in the filter chips.
  expect(chips()).toEqual([he.topicAll.message, he.testsGrades.message, he.testsExams.message]);
  type('80');
  await says('tests', 'examNoRooms');

  await view('grades');
  // An exam that is ahead has no result date, so it comes after a dated result.
  expect(testRows()).toEqual(['עבודה', 'מבחן · מועד א']);
  silent('tests', 'examNoRooms', 'nextWhere', 'nextExamsHint');
  await says('tests', 'averageHint');
  expect(panelOf('tests').querySelector('.sr[role=status]')!.textContent).toBe(
    `${he.searchCount.message} 2`,
  );
  expect(fields()[0]!.value).toBe('80');

  await view('exams');
  expect(testRows()).toEqual(['מבחן · מועד א', 'מועד נוסף · מועד א']);
  expect(panelOf('tests').querySelector('.group details, .group h3')).toBeNull();
  silent('tests', 'averageHint', 'testsOpenHint');
  await says('tests', 'examNoRooms');
  // The linked test has a file, so the column keeps its title.
  expect(titles('tests').at(-1)).toBe(he.colGrade.message);
  expect(fields()[0]!.value).toBe('80');
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['grades', 'gradesEmpty'],
  ['exams', 'examsEmpty'],
] as const)('tests filter %s with nothing in it', async (name, key) => {
  location.hash = `tests/${name}`;
  const exams = saved(name === 'grades' ? [examAt(TODAY + 240 * hour)] : []);
  // "No grades" is said only once the grades list was read too.
  const courseGrades = {
    items: [{ semester: 'א', course: 'x', kind: 'שעור', sitting: '1', grade: 'טרם', appealBy: '' }],
    readAt: TODAY,
  };
  await browser.storage.local.set({ courseGrades });
  const tracker = { baseUrl: 'https://moodle.example.ac.il', fetchedAt: 1, courses: [] };
  await next({ tracker, exams, tests: { readAt: TODAY, tests: [] } });
  await says('tests', key);
  silent('tests', 'testsEmpty');
  vi.mocked(Date.now).mockRestore();
});

test('tests filter: exams without files or a grade have no third title', async () => {
  location.hash = 'tests/exams';
  await next({ exams: saved([examAt(TODAY + 240 * hour)]) });
  await vi.waitFor(() => expect(titles('tests')).toHaveLength(4));
  expect(titles('tests').at(-1)).toBe('');
  // The hint about tests is not for this filter.
  silent('tests', 'testsOpenHint');
  vi.mocked(Date.now).mockRestore();
});

// Sunday 10 January 2027, 08:00 in Israel.
const SUNDAY = Date.parse('2027-01-10T08:00:00+02:00');
const HOUR = 3_600_000;
const FULL = '2027 א אלגברה כהן דנה';
const zoomUrl = 'https://moodle.example.ac.il/mod/zoom/view.php?id=5';
const meetingAt = (title: string, at = SUNDAY + 2 * HOUR, extra: object = {}) =>
  popupItem(9, at, {
    kind: 'meeting',
    title,
    durationMs: HOUR,
    url: zoomUrl,
    course: { id: 1, name: FULL },
    ...extra,
  });
const lessonOf = (start = SUNDAY + 2 * HOUR, more: object = {}) => ({
  start,
  end: start + HOUR,
  title: 'אלגברה',
  room: '101',
  ...more,
});
const examOf = (more: object = {}) => ({
  start: Date.parse('2027-01-12T00:00:00+02:00'),
  timed: false,
  course: '900001 אלגברה',
  type: 'מבחן',
  sitting: 'א',
  room: 'טרם נקבע',
  ...more,
});

/** The popup with מידע-נט connected. */
async function nextPage(items: object[], stored: object = {}, panel = false) {
  if (!vi.isFakeTimers()) vi.spyOn(Date, 'now').mockReturnValue(SUNDAY);
  render(null, root);
  const cache = {
    baseUrl: PANEL_BASE,
    fetchedAt: SUNDAY,
    items,
    courses: [{ id: 1, name: FULL }],
  };
  const courseColors = { baseUrl: PANEL_BASE, slots: { 1: 4 } };
  // Where the course's name ends, as מידע-נט tells it.
  const tests = { tests: [{ course: '900001 אלגברה' }], readAt: 1 };
  await browser.storage.local.remove(['lessons', 'exams']);
  await browser.storage.local.set({ baseUrl: PANEL_BASE, cache, courseColors, tests, ...stored });
  sendMessage.mockResolvedValue({ ok: false, error: 'NOT_LOGGED_IN' });
  render(<App panel={panel} />, root);
}
const readNow = (items: object[], readAt = SUNDAY) => ({ items, readAt });
const heads = () => [...root.querySelectorAll('section h2')].map((h) => h.textContent);
const under = (key: keyof typeof he) =>
  [...root.querySelectorAll('section')].find(
    (s) => s.querySelector('h2')!.textContent === he[key].message,
  )!;
const rowsUnder = (key: keyof typeof he) => [...under(key).querySelectorAll('a.item')];

test('popup next: a lesson with its Zoom meeting is one row, an exam with no hour or room', async () => {
  const late = popupItem(1, SUNDAY + 30 * 24 * HOUR, { course: { id: 1, name: FULL } });
  await nextPage([late, meetingAt('אלגברה - תגבור')], {
    lessons: readNow([lessonOf()]),
    exams: readNow([examOf()]),
  });
  await vi.waitFor(() => expect(heads()).toContain(he.nextExam.message));
  // Homework first, and no Zoom section of its own.
  expect(heads()).toEqual([he.nextLesson.message, he.nextExam.message, he.group_later.message]);
  const [lesson, ...more] = rowsUnder('nextLesson');
  expect(more).toEqual([]);
  // The course was matched by its name, and has its colour.
  expect(lesson!.className).toBe('item c4');
  expect(lesson!.querySelector('b')!.textContent).toBe('אלגברה');
  expect(lesson!.getAttribute('href')).toBe(zoomUrl.replace('view.php', 'loadmeeting.php'));
  expect(lesson!.getAttribute('title')).toBe(`${FULL} · אלגברה - תגבור`);
  expect(lesson!.querySelector('.muted')!.textContent).toMatch(
    /10:00 · מיקום: 101 · קישור ל-Zoom$/,
  );
  const [exam] = rowsUnder('nextExam');
  expect(exam!.className).toBe('item c4');
  expect(exam!.getAttribute('href')).toMatch(/dashboard\.html#tests\/exams$/);
  expect(exam!.querySelector('.pill.warn')!.textContent).toBe('מחרתיים');
  const when = exam!.querySelector('.muted')!.textContent!;
  expect(when).not.toContain(':');
  expect(when).toContain(he.roomNotSet.message);
});

test('popup next: a test from Moodle is the next exam only when it is earlier', async () => {
  const tracker = {
    baseUrl: PANEL_BASE,
    fetchedAt: SUNDAY,
    courses: [
      {
        id: 1,
        name: FULL,
        activities: [],
        posts: [{ id: 7, title: 'בוחן 2 נדחה ל-17.1', at: SUNDAY }],
      },
    ],
  };
  await nextPage([], { tracker, exams: readNow([examOf({ start: SUNDAY + 960 * HOUR })]) });
  await vi.waitFor(() => expect(heads()).toContain(he.nextExam.message));
  const [row, ...more] = rowsUnder('nextExam');
  expect(more).toEqual([]);
  expect(row!.getAttribute('href')).toBe(`${PANEL_BASE}/mod/forum/discuss.php?d=7`);
  expect(row!.textContent).toContain(he.toldPost.message);
  expect(row!.querySelector('time')!.textContent).not.toContain(':');

  await nextPage([], { tracker, exams: readNow([examOf()]) });
  await vi.waitFor(() => expect(heads()).toContain(he.nextExam.message));
  expect(root.textContent).not.toContain(he.toldPost.message);
});

test.each([
  ['certain', "שיעור יום א'", true],
  ['uncertain', 'שיעור יום ב', false],
] as const)('popup next: a Sunday lesson with a %s Zoom link', async (_, name, certain) => {
  const item = { id: 5, name, module: 'zoom', url: zoomUrl };
  await nextPage([], {
    lessons: readNow([lessonOf(SUNDAY + 2 * HOUR, { room: 'כיתה וירטואלית' })]),
    searchIndex: { baseUrl: PANEL_BASE, at: 1, courses: [{ id: 1, name: FULL, items: [item] }] },
  });
  await vi.waitFor(() => expect(heads()).toContain(he.nextLesson.message));
  const [lesson] = rowsUnder('nextLesson');
  expect(lesson!.textContent).not.toContain('וירטואלית');
  expect(lesson!.getAttribute('href')).toMatch(certain ? /mod\/zoom/ : /dashboard\.html#week$/);
  expect(lesson!.textContent!.includes(he.zoomLink.message)).toBe(certain);
  const page = under('nextLesson').querySelector('.change-line a');
  expect(page?.getAttribute('href')).toBe(
    certain ? undefined : `${PANEL_BASE}/course/view.php?id=1`,
  );
});

test('popup next: a lesson without Zoom leads to the timetable; an exam today stays all day', async () => {
  const start = Date.parse('2027-01-10T07:00:00+02:00');
  await nextPage([], {
    lessons: readNow([lessonOf(SUNDAY + 26 * HOUR)]),
    exams: readNow([examOf({ start, timed: true, room: '7' })]),
  });
  await vi.waitFor(() => expect(heads()).toContain(he.nextExam.message));
  const [lesson] = rowsUnder('nextLesson');
  expect(lesson!.getAttribute('href')).toMatch(/dashboard\.html#week$/);
  expect(lesson!.querySelector('.rel')!.textContent).toBe('מחר');
  expect(lesson!.textContent).not.toContain('Zoom');
  expect(rowsUnder('nextExam')[0]!.querySelector('.muted')!.textContent).toMatch(
    /07:00 · מיקום: 7$/,
  );
  // Without an hour, a bare 7 would read as one. A full room needs no label.
  for (const [room, shown] of [
    ['7', /· מיקום: 7$/],
    ['305ב בניין ב', /· 305ב בניין ב$/],
  ] as const) {
    await nextPage([], { exams: readNow([examOf({ room })]) });
    await vi.waitFor(() =>
      expect(rowsUnder('nextExam')[0]!.querySelector('.muted')!.textContent).toMatch(shown),
    );
  }
});

test.each([
  ['אלגברה - תגבור', 'אלגברה - תגבור'],
  ["קורס אלגברה, סימסטר א'", 'אלגברה'],
])('popup next: only a Zoom meeting, "%s", is drawn as without מידע-נט', async (title, shown) => {
  const row = () => under('nextMeeting').querySelector('a.item')!.outerHTML;
  await nextPage([meetingAt(title)], { lessons: readNow([]), exams: readNow([]) });
  await vi.waitFor(() => expect(heads()).toEqual([he.nextMeeting.message]));
  expect(under('nextMeeting').querySelector('b')!.textContent).toBe(shown);
  const connected = row();
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await nextPage([meetingAt(title)]);
  await vi.waitFor(() => expect(heads()).toEqual([he.nextMeeting.message]));
  expect(row()).toBe(connected);
});

test('popup next: never read, all over, and without the connection', async () => {
  const links = () =>
    [...root.querySelectorAll('p.muted a')].map((a) => [
      a.textContent,
      a.getAttribute('href')!.replace(/.*#/, ''),
    ]);
  await nextPage([]);
  await vi.waitFor(() =>
    expect(links()).toEqual([
      [`${he.nextLesson.message} ${he.lessonWaits.message}.`, 'week'],
      [`${he.nextExam.message} ${he.examWaits.message}.`, 'tests'],
    ]),
  );
  expect(root.textContent).not.toContain(he.nextOld.message);

  await nextPage([meetingAt('אלגברה')], {
    lessons: readNow([lessonOf(SUNDAY - 48 * HOUR)]),
    exams: readNow([examOf({ start: SUNDAY - 48 * HOUR })]),
  });
  await shows(he.nextLessonsPast.message);
  await shows(he.nextExamsPast.message);
  expect(heads()).toEqual([he.nextMeeting.message]);

  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await nextPage([meetingAt('אלגברה')], {
    lessons: readNow([lessonOf()]),
    exams: readNow([examOf()]),
  });
  await vi.waitFor(() => expect(heads()).toEqual([he.nextMeeting.message]));
  expect(root.textContent).not.toContain(he.lessonWaits.message);
});

test.each([
  ['lessons', 8, 0, 'week'],
  ['exams', 0, 31, 'tests'],
  ['both fresh', 6, 29, undefined],
])('popup next: old data (%s) gets one notice', async (_, lessonDays, examDays, to) => {
  const ago = (days: number) => SUNDAY - days * 24 * HOUR;
  await nextPage([], {
    lessons: readNow([lessonOf()], ago(lessonDays)),
    exams: readNow([examOf()], ago(examDays)),
  });
  await vi.waitFor(() => expect(heads()).toContain(he.nextExam.message));
  const notices = [...root.querySelectorAll('.notice:not([role])')].filter((n) =>
    n.textContent!.includes(he.nextOld.message),
  );
  expect(notices).toHaveLength(to ? 1 : 0);
  if (to) expect(notices[0]!.querySelector('a')!.getAttribute('href')).toMatch(`#${to}`);
});

test('popup next: the panel follows the clock and the saved lessons', async () => {
  vi.useFakeTimers({ now: SUNDAY, toFake: ['Date', 'setInterval', 'clearInterval'] });
  const start = SUNDAY + 2 * MINUTE;
  await nextPage([], { lessons: readNow([lessonOf(start, { end: start + 2 * MINUTE })]) }, true);
  await vi.waitFor(() => expect(heads()).toContain(he.nextLesson.message));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const side = () => rowsUnder('nextLesson')[0]!.querySelector('b')!.nextElementSibling!;
  expect(side().textContent).toBe('היום');
  await minutes(2);
  expect(side().textContent).toBe(he.meetingNow.message);
  await minutes(2);
  expect(heads()).not.toContain(he.nextLesson.message);
  await browser.storage.local.set({ lessons: readNow([lessonOf(SUNDAY + 24 * HOUR)]) });
  await vi.waitFor(() => expect(side().textContent).toBe('מחר'));
  // After midnight in Israel the same lesson is today's.
  await minutes(16 * 60);
  expect(side().textContent).toBe('היום');
});

test('tests: a press answers under its row, and holds the other file buttons', async () => {
  let answer!: (value: unknown) => void;
  const send = vi.fn(() => new Promise((resolve) => (answer = resolve)));
  const query = vi.fn().mockResolvedValue([{ id: 3, windowId: 1 }]);
  Object.assign(browser.tabs, { query, sendMessage: send });
  await dashboard(graded('טרם', { notebook: true }));
  const file = await element<HTMLButtonElement>('button.file');
  const line = () => file.closest('.row')!.querySelector('.file-line')!;
  // There before anything is said in it.
  expect(line().getAttribute('role')).toBe('status');
  expect(line().textContent).toBe('');
  const files = () => [...root.querySelectorAll('button.file')];
  file.click();
  await vi.waitFor(() =>
    expect(files().map((b) => b.getAttribute('aria-disabled'))).toEqual(['true', 'true']),
  );
  (files()[1] as HTMLButtonElement).click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(file.disabled).toBe(false);
  expect(root.querySelector('.score-open')!.getAttribute('aria-disabled')).toBeNull();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  answer({ focus: false });
  await vi.advanceTimersByTimeAsync(100);
  expect(line().textContent).toBe(he.getDone.message);
  expect(file.getAttribute('aria-disabled')).toBe('false');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(line().textContent).toBe('');
  vi.useRealTimers();
});

/** The exam dates' button, its lines and the tabs behind them. `answer`: ends the latest press. */
function examTabs() {
  let answer!: (value: unknown) => void;
  const send = vi.fn(() => new Promise((resolve) => (answer = resolve)));
  const tabs = {
    query: vi.fn().mockResolvedValue([{ id: 3, windowId: 1 }]),
    sendMessage: send,
    create: vi.fn().mockResolvedValue({ id: 7, windowId: 1 }),
    get: vi.fn().mockResolvedValue({}),
    remove: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue({}),
  };
  Object.assign(browser.tabs, tabs);
  return { ...tabs, answer: (value: unknown) => answer(value) };
}
const examButtons = () =>
  [...panelOf('tests').querySelectorAll('button')].filter((b) =>
    [he.examsLoad.message, he.examsUpdate.message].includes(b.textContent!),
  );
const examLine = (at = 'main') => panelOf('tests').querySelector(`[data-line="exams-${at}"]`)!;

test('tests: the exam dates and a file exclude each other; focus goes to the line', async () => {
  location.hash = 'tests';
  const tabs = examTabs();
  await dashboard(graded('טרם', { notebook: true }));
  const file = await element<HTMLButtonElement>('button.file');
  await vi.waitFor(() => expect(examButtons()).toHaveLength(1));
  const [load] = examButtons();
  expect(load!.closest('.box')!.textContent).toContain(he.examsMissing.message);
  expect(load!.className).toBe('primary');
  expect(panelOf('tests').textContent).not.toContain(he.nextExamsHint.message);

  // A file first: the exam button waits.
  file.click();
  await vi.waitFor(() => expect(load!.getAttribute('aria-disabled')).toBe('true'));
  load!.click();
  expect(tabs.create).not.toHaveBeenCalled();
  tabs.answer({ focus: false });
  await vi.waitFor(() => expect(file.closest('.row')!.textContent).toContain(he.getDone.message));

  // Then the dates: the files wait, and the file's line goes.
  load!.focus();
  load!.click();
  await vi.waitFor(() => expect(examLine().textContent).toBe(he.examsWorking.message));
  expect(examLine().getAttribute('role')).toBe('status');
  expect(file.closest('.row')!.textContent).not.toContain(he.getDone.message);
  expect(file.getAttribute('aria-disabled')).toBe('true');
  expect(tabs.create).toHaveBeenCalledTimes(1);
  const queries = tabs.query.mock.calls.length;
  file.click();
  expect(tabs.query).toHaveBeenCalledTimes(queries);
  // The page saved them, so the box and its button are gone before the answer.
  await browser.storage.local.set({ exams: saved([examAt(Date.now() + 240 * hour)]) });
  await vi.waitFor(() => expect(load!.isConnected).toBe(false));
  await vi.waitFor(() =>
    expect(tabs.sendMessage).toHaveBeenLastCalledWith(
      7,
      expect.objectContaining({ load: 'exams' }),
    ),
  );
  tabs.answer('loaded');
  await vi.waitFor(() => expect(examLine().textContent).toBe(he.examsDone.message));
  await vi.waitFor(() => expect(document.activeElement).toBe(examLine()));
  expect(file.getAttribute('aria-disabled')).toBe('false');
  expect(tabs.remove).toHaveBeenCalledWith(7);
});

test('tests: after a page that cannot be read, the focus is on the line or its button', async () => {
  location.hash = 'tests/exams';
  const tabs = examTabs();
  const exams = saved([examAt(Date.now() + 240 * hour)]);
  await browser.storage.local.set({ exams });
  await dashboard(graded('טרם'));
  await vi.waitFor(() => expect(examButtons()).toHaveLength(1));
  const [again] = examButtons();
  again!.focus();
  again!.click();
  await vi.waitFor(() => expect(tabs.sendMessage).toHaveBeenCalled());
  await browser.storage.local.set({ exams: { ...exams, unreadable: true } });
  // The notice brings a button of its own.
  await vi.waitFor(() => expect(examButtons()).toHaveLength(2));
  tabs.answer('unreadable');
  const line = panelOf('tests').querySelector('[data-line="exams-foot"]')!;
  await vi.waitFor(() => expect(line.textContent).toContain(he.examsFailed.message));
  expect(document.activeElement).toBe(again);

  // From the box, whose button goes with it.
  await browser.storage.local.remove('exams');
  await vi.waitFor(() => expect(panelOf('tests').querySelector('.box .primary')).not.toBeNull());
  const load = panelOf('tests').querySelector<HTMLButtonElement>('.box .primary')!;
  load.focus();
  load.click();
  await vi.waitFor(() => expect(examLine().textContent).toBe(he.examsWorking.message));
  await browser.storage.local.set({ exams: { items: [], readAt: Date.now(), unreadable: true } });
  await vi.waitFor(() => expect(load.isConnected).toBe(false));
  await vi.waitFor(() => expect(tabs.sendMessage).toHaveBeenCalledTimes(2));
  tabs.answer('unreadable');
  await vi.waitFor(() => expect(examLine().textContent).toContain(he.examsFailed.message));
  await vi.waitFor(() => expect(document.activeElement).toBe(examLine()));
});

test('tests: a failed load says how to do it by hand, and done goes unless focused', async () => {
  location.hash = 'tests';
  const tabs = examTabs();
  await dashboard(graded('טרם'));
  await vi.waitFor(() => expect(examButtons()).toHaveLength(1));
  examButtons()[0]!.click();
  await vi.waitFor(() => expect(tabs.sendMessage).toHaveBeenCalled());
  tabs.answer('unreadable');
  await vi.waitFor(() => expect(examLine().textContent).toContain(he.examsFailed.message));
  expect(examLine().textContent).toContain(he.nextExamsHint.message);
  expect(examLine().querySelector('a')!.textContent).toBe(he.testsOpenYedion.message);
  expect(document.activeElement).toBe(document.body);

  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  examButtons()[0]!.click();
  await vi.advanceTimersByTimeAsync(600);
  tabs.answer('loaded');
  await vi.advanceTimersByTimeAsync(100);
  (examLine() as HTMLElement).focus();
  await vi.advanceTimersByTimeAsync(25_000);
  expect(examLine().textContent).toBe(he.examsDone.message);
  (examLine() as HTMLElement).blur();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(examLine().textContent).toBe('');
  vi.useRealTimers();
});

test.each([
  ['fresh', saved([examAt(TODAY + 240 * hour)]), 'foot'],
  ['old', saved([examAt(TODAY + 240 * hour)], { readAt: TODAY - 40 * 24 * hour }), 'notice'],
  ['unreadable and past', saved([examAt(TODAY - 72 * hour)], { unreadable: true }), 'notice'],
  ['never read', undefined, 'box'],
] as const)('tests: one exam button on screen, %s', async (_, exams, where) => {
  location.hash = 'tests/exams';
  const tests = { readAt: TODAY - 90 * 24 * hour, tests: [] };
  await next({ ...(exams && { exams }), tests });
  await vi.waitFor(() => expect(examButtons()).toHaveLength(1));
  const [button] = examButtons();
  expect(button!.closest('.notice, .box, .read-at')!.className).toBe(
    where === 'foot' ? 'read-at' : where,
  );
  expect(button!.className).toBe({ foot: 'quiet', notice: '', box: 'primary' }[where]);
  if (where === 'foot') {
    // The exams' own date, not the tests'.
    const read = () => panelOf('tests').querySelector('.foot .read-at p')!.textContent;
    expect(read()).toContain('10 בינו׳ 2027');
    expect(read()).toMatch(new RegExp(`^${he.testsReadAt.message} .*\\. ${he.notAuto.message}$`));
    // Under "everything", the oldest of all, and no button that would leave that date as it is.
    await view('');
    await vi.waitFor(() => expect(read()).toContain(he.oldestReadAt.message));
    expect(read()).not.toContain('10 בינו׳ 2027');
    expect(examButtons()).toHaveLength(0);
    // Under "grades", the tests' own date.
    await view('grades');
    await vi.waitFor(() =>
      expect(panelOf('tests').querySelector('.foot')!.textContent).toContain(
        he.testsListReadAt.message,
      ),
    );
  }
  vi.mocked(Date.now).mockRestore();
});

test('calendar and top line lead to the button', async () => {
  await next({ tracker: { baseUrl: PANEL_BASE, fetchedAt: TODAY, courses: [] } });
  await vi.waitFor(() =>
    expect(calendar().querySelector('a[href="#tests/exams"]')!.textContent).toBe(
      he.calLoadExams.message,
    ),
  );
  await vi.waitFor(() => expect(line()).toContain(he.examWaits.message));
  const missing = root.querySelector('.now .exam a')!;
  expect(missing.getAttribute('href')).toBe('#tests/exams');
  vi.mocked(Date.now).mockRestore();
});

const DAY_MS = 86_400_000;
const dateSelect = () => panelOf('posts').querySelector<HTMLSelectElement>('.dates select')!;
const chooseDates = (value: string) => {
  dateSelect().value = value;
  dateSelect().dispatchEvent(new Event('change', { bubbles: true }));
};
const chipCounts = () =>
  [...panelOf('posts').querySelectorAll('.topics .chip')].map(
    (c) => c.querySelector('bdi')?.textContent ?? '',
  );
const hiddenLine = () =>
  [...panelOf('posts').querySelectorAll('button')].find(
    (b) => b.textContent === he.datesClear.message,
  )?.parentElement;

/** Course 1: an old and a fresh help post and four general ones; course 2: old help posts only. */
async function datedPosts(hash: string, more: object[] = []) {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  location.hash = hash;
  const help = (id: number, back: number) => ({
    id,
    title: 'שעות קבלה',
    at: TODAY - back * DAY_MS,
  });
  const general = (id: number) => ({ id, title: `ישנה ${id}`, at: TODAY - (40 + id) * DAY_MS });
  const changes = { at: 1, files: [], posts: [] };
  await withCourses([
    course(1, { posts: [help(5, 1), ...[1, 2, 3, 4].map(general)], changes }),
    course(2, { posts: [help(6, 50)], changes }),
    ...more,
  ]);
  await vi.waitFor(() => expect(dateSelect()).not.toBeNull());
}

test('posts by date: counts, the hidden line, and the way back', async () => {
  await datedPosts('posts');
  const all = chipCounts();
  expect(all[0]).toBe('6');
  expect(hiddenLine()).toBeUndefined();

  chooseDates('3');
  await vi.waitFor(() => expect(chipCounts()[0]).toBe('1'));
  expect(hiddenLine()!.textContent).toContain(`${he.datesHidden.message} 5`);
  expect(hiddenLine()!.className).toBe('muted');
  expect(groupNames('posts')).toEqual(['קורס 1']);
  expect(panelOf('posts').querySelector('[role=status]')!.textContent).toBe(
    `${he.searchCount.message} 1`,
  );

  // Over a month: the fresh one is out, the four old ones are all in sight.
  chooseDates('month');
  await vi.waitFor(() => expect(chipCounts()[0]).toBe('5'));
  expect(panelOf('posts').querySelector('.part')).toBeNull();
  expect(panelOf('posts').querySelectorAll('.row')).toHaveLength(5);

  // The choice survives another topic and another tab.
  location.hash = 'tasks';
  await new Promise((resolve) => setTimeout(resolve, 20));
  location.hash = 'posts/help';
  // Who to ask has no date: no date line, and the choice hides nothing there.
  await vi.waitFor(() => expect(dateSelect()).toBeNull());
  expect(hiddenLine()).toBeUndefined();
  await vi.waitFor(() => expect(panelOf('posts').querySelectorAll('.row')).toHaveLength(2));
  location.hash = 'posts';
  await vi.waitFor(() =>
    expect(hiddenLine()!.textContent).toContain(`${he.datesHidden.message} 1`),
  );
  expect(dateSelect().value).toBe('month');

  [...hiddenLine()!.querySelectorAll('button')][0]!.click();
  await vi.waitFor(() => expect(chipCounts()).toEqual(all));
  expect(dateSelect().value).toBe('all');
  expect(document.activeElement).toBe(dateSelect());
  vi.mocked(Date.now).mockRestore();
});

test('posts by date: help keeps its buttons, whatever range was chosen elsewhere', async () => {
  await datedPosts('posts');
  chooseDates('dates');
  await vi.waitFor(() =>
    expect(panelOf('posts').querySelectorAll('input[type=date]')).toHaveLength(2),
  );
  // Nothing typed yet: nothing is hidden.
  expect(hiddenLine()).toBeUndefined();
  const [from] = panelOf('posts').querySelectorAll<HTMLInputElement>('input[type=date]');
  from!.value = '2030-01-01';
  from!.dispatchEvent(new Event('input', { bubbles: true }));
  await inTab('posts', he.datesEmpty.message);
  await vi.waitFor(() => expect(groupNames('posts')).toEqual([]));
  expect(chipCounts().every((n) => n === '')).toBe(true);
  expect(textOf('posts')).not.toContain(he.postsEmpty.message);
  expect(textOf('posts')).toContain(he.dateFrom.message);

  location.hash = 'posts/help';
  await vi.waitFor(() => expect(groupNames('posts')).toEqual(['קורס 1', 'קורס 2']));
  expect(dateSelect()).toBeNull();
  expect(panelOf('posts').querySelectorAll('.ask-button')).toHaveLength(2);
  expect(textOf('posts')).not.toContain(he.datesEmpty.message);
  vi.mocked(Date.now).mockRestore();
});

test('posts by date: a hidden undated message makes it a notice', async () => {
  const changes = { at: 1, files: [], posts: [] };
  await datedPosts('posts', [course(3, { posts: [{ id: 9, title: 'בלי תאריך' }], changes })]);
  chooseDates('month');
  await vi.waitFor(() => expect(hiddenLine()!.className).toContain('notice'));
  expect(hiddenLine()!.textContent).toContain(he.datesImportant.message);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['both loads work', true, true],
  ['one fails', false, false],
])('refresh: keeps the focus, ignores a second press; %s', async (_, ok, says) => {
  await dashboard();
  await vi.waitFor(() => expect(root.querySelector('button.refresh')).not.toBeNull());
  const button = root.querySelector<HTMLButtonElement>('button.refresh')!;
  await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
  const finish: ((value: unknown) => void)[] = [];
  sendMessage.mockClear();
  sendMessage.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
  button.focus();
  button.click();
  await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
  expect(button.disabled).toBe(false);
  button.click();
  // Courses, homework, and the files a moment later.
  await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(3));
  const status = root.querySelector('header [role=status]')!;
  expect(status.textContent).toBe('');
  // The label stays in the button, so its width does; a screen reader hears that it loads.
  expect(button.textContent).toBe(he.refresh.message);
  expect(button.getAttribute('aria-label')).toBe(he.loading.message);
  const empty = { baseUrl: 'https://moodle.example.ac.il', fetchedAt: 2, courses: [], items: [] };
  finish[0]!({ ok: true, tracker: empty, cache: empty });
  finish[2]!({ ok: true, list: { baseUrl: empty.baseUrl, at: 2, courses: [] } });
  finish[1]!(
    ok ? { ok: true, tracker: empty, cache: empty } : { ok: false, error: 'NOT_LOGGED_IN' },
  );
  await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  // One text, shown where the time stands and announced.
  expect(status.textContent).toBe(says ? he.updatedNow.message : '');
  if (says) {
    expect(root.querySelector('header .update')!.textContent).toBe(status.textContent);
    await vi.waitFor(() => expect(status.textContent).toBe(''), { timeout: 3500 });
  }
  expect(button.getAttribute('aria-label')).toBeNull();
  if (!ok) expect(panelOf('tasks').ownerDocument.querySelector('[role=alert]')).not.toBeNull();
  expect(document.activeElement).toBe(button);
});

test('header: taking the seen mark back does not wipe what a refresh just said', async () => {
  const head = (marked: boolean) =>
    render(<Header marked={marked} onRefresh={async () => true} />, root);
  const said = () => root.querySelector('.said')!.textContent;
  head(true);
  await vi.waitFor(() => expect(said()).toBe(he.newSeenDone.message));
  root.querySelector<HTMLButtonElement>('button.refresh')!.click();
  await vi.waitFor(() => expect(said()).toBe(he.updatedNow.message));
  head(false);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(said()).toBe(he.updatedNow.message);
});

test('the file list button keeps the focus while it loads', async () => {
  location.hash = 'files';
  sendMessage.mockResolvedValue({ ok: false, error: 'NETWORK' });
  await dashboard();
  const update = () =>
    root.querySelector<HTMLButtonElement>('.search-foot button') as HTMLButtonElement;
  await vi.waitFor(() => expect(update()).not.toBeNull());
  sendMessage.mockClear();
  sendMessage.mockImplementation(() => new Promise(() => {}));
  update().focus();
  update().click();
  await vi.waitFor(() => expect(update().getAttribute('aria-disabled')).toBe('true'));
  expect(update().disabled).toBe(false);
  update().click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

/** A course whose work, files and messages were all checked. */
const checked = (id: number, extra: object = {}) =>
  course(id, { posts: [], changes: { at: TODAY, files: [], posts: [] }, ...extra });
const card = (kind: 'task' | 'lesson' | 'exam') => root.querySelector(`.now .tile.${kind}`);
const DAYS = 24 * hour;
const openItem = (at: number, actionable = true) => ({
  id: 1,
  kind: 'homework',
  title: 'מטלה',
  url: 'https://moodle.example.ac.il/mod/assign/view.php?id=1',
  course: { id: 1, name: 'קורס' },
  at,
  actionable,
});

test.each([
  ['good and empty', [], 0, true, 'noOpenHomework', 'box done'],
  ['failed and empty', [], 0, false, 'lineStale', 'box'],
  ['old and empty', [], 2 * DAYS, true, 'noOpenHomework', 'box done'],
  ['old, not refreshed', [], 2 * DAYS, false, 'lineStale', 'box'],
  ['only late work', [openItem(TODAY - hour)], 0, true, 'lineNoMore', undefined],
] as const)('cards: the list is %s', async (_, items, age, works, text, box) => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = { baseUrl, items, fetchedAt: TODAY - age };
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [checked(1)] };
  await browser.storage.local.set({ baseUrl, cache, tracker });
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker'
      ? { ok: true, tracker }
      : works
        ? { ok: true, cache: { ...cache, fetchedAt: TODAY } }
        : { ok: false, error: 'NETWORK' },
  );
  await next({});
  await vi.waitFor(() => expect(card('task')!.textContent).toContain(he[text].message));
  const done = text === 'noOpenHomework';
  await vi.waitFor(() => expect(panelOf('tasks').querySelector('.box')?.className).toBe(box));
  expect(textOf('tasks').includes(he.noOpenHomework.message)).toBe(done);
  expect(textOf('tasks').includes(he.tasksUnknown.message)).toBe(text === 'lineStale');
  vi.mocked(Date.now).mockRestore();
});

test('cards: a saved list from days ago never says there is nothing, even before the answer', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [checked(1)] };
  await browser.storage.local.set({
    baseUrl,
    cache: { baseUrl, items: [], fetchedAt: TODAY - 2 * DAYS },
    tracker,
  });
  sendMessage.mockImplementation((message) =>
    message === 'tracker' ? Promise.resolve({ ok: true, tracker }) : new Promise(() => {}),
  );
  await next({});
  await vi.waitFor(() =>
    expect(card('task')!.textContent).toBe(`${he.type_assign.message}${he.loading.message}`),
  );
  expect(textOf('tasks')).not.toContain(he.noOpenHomework.message);
  expect(card('task')!.textContent).not.toContain(he.noOpenHomework.message);
  vi.mocked(Date.now).mockRestore();
});

const read = <T,>(items: T[], age = 0, more = {}) => ({ readAt: TODAY - age, items, ...more });

test.each([
  ['never read', undefined, 'lessonWaits', 'examWaits'],
  ['read, nothing ahead', read([]), 'lineNoLesson', 'lineNoExam'],
  ['read long ago, nothing', read([], 60 * DAYS), 'lineOld', 'lineOld'],
  ['unreadable, nothing', read([], 0, { unreadable: true }), 'lineOld', 'lineOld'],
  ['all over', 'past', 'lineLessonsPast', 'lineExamsPast'],
] as const)('cards: lessons and exams %s', async (_, saved, lesson, exam) => {
  await next(
    saved === 'past'
      ? {
          lessons: read([lessonAt(TODAY - 3 * hour)]),
          exams: read([examAt(TODAY - 3 * DAYS)]),
        }
      : saved
        ? { lessons: saved, exams: saved }
        : {},
  );
  // Where there is a next step, the arrow follows the words.
  const said = (key: typeof lesson | typeof exam) => he[key].message;
  const arrow = (kind: 'lesson' | 'exam') => !!card(kind)!.querySelector('a .onward .icon');
  await vi.waitFor(() =>
    expect(card('lesson')!.querySelector('a')!.textContent).toBe(said(lesson)),
  );
  expect(card('exam')!.querySelector('a')!.textContent).toBe(said(exam));
  expect([arrow('lesson'), arrow('exam')]).toEqual([lesson, exam].map((k) => !/^lineNo/.test(k)));
  expect(card('exam')!.querySelector('a')!.getAttribute('href')).toBe('#tests/exams');
  vi.mocked(Date.now).mockRestore();
});

test('cards: without מידע-נט, the exam card only says what connecting brings', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await next({ lessons: read([lessonAt(TODAY + hour)]) });
  await shows(he.notLoggedIn.message);
  await says('week', 'weekConnectHint');
  expect(card('task')).not.toBeNull();
  expect(card('lesson')).toBeNull();
  expect(card('exam')!.textContent).toContain(he.connectLine.message);
  expect(card('exam')!.querySelector('a')!.getAttribute('href')).toBe('#week');
  vi.mocked(Date.now).mockRestore();
});

test('cards: one link each, the late mark beside it and never inside', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = {
    baseUrl,
    fetchedAt: TODAY,
    items: [
      openItem(TODAY - hour),
      {
        ...openItem(TODAY + hour),
        id: 2,
        url: 'https://moodle.example.ac.il/mod/assign/view.php?id=2',
      },
    ],
  };
  sendMessage.mockReturnValue(new Promise(() => {}));
  await next({
    cache,
    tracker: { baseUrl, fetchedAt: TODAY, courses: [] },
    lessons: read([lessonAt(TODAY - hour / 2)]),
    exams: read([examAt(TODAY + DAYS)]),
  });
  await vi.waitFor(() => expect(card('exam')!.querySelector('.main.wide')).not.toBeNull());
  for (const kind of ['task', 'lesson', 'exam'] as const) {
    expect(card(kind)!.querySelectorAll('a.main'), kind).toHaveLength(1);
  }
  expect(card('task')!.querySelectorAll('a.late')).toHaveLength(1);
  expect(root.querySelector('.now a a')).toBeNull();
  expect(card('lesson')!.querySelector('b')!.textContent).toBe(he.meetingNow.message);
  // The link's name has the label, the time and the rest.
  const ids = card('task')!.querySelector('a.main')!.getAttribute('aria-labelledby')!.split(' ');
  expect(ids.map((id) => document.getElementById(id)!.textContent)).toEqual([
    he.lineNextTask.message,
    expect.any(String),
    'קורס · מטלה',
  ]);
  vi.mocked(Date.now).mockRestore();
});

test('cards: a course that failed to load is never "all done"', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = { baseUrl, items: [], fetchedAt: TODAY };
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [course(1, { failed: true })] };
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker' ? { ok: true, tracker } : { ok: true, cache },
  );
  await next({ cache, tracker });
  await vi.waitFor(() => expect(card('task')!.textContent).toContain(he.linePartial.message));
  expect(panelOf('tasks').querySelector('.box.done')).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['a course was not checked', {}, [], 'linePartial', 'tasksPartial'],
  ['only late work, one course not checked', {}, [openItem(TODAY - hour)], 'linePartial', ''],
  ['everything was checked', undefined, [], 'noOpenHomework', 'noOpenHomework'],
] as const)('cards: no tick under missing data, %s', async (_, unchecked, items, text, box) => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = { baseUrl, items, fetchedAt: TODAY };
  const courses = [checked(1), unchecked ? course(2, unchecked) : checked(2)];
  const tracker = { baseUrl, fetchedAt: TODAY, courses };
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker' ? { ok: true, tracker } : { ok: true, cache },
  );
  await next({ cache, tracker });
  await vi.waitFor(() => expect(card('task')!.textContent).toContain(he[text].message));
  const shown = panelOf('tasks').querySelector('.box')?.textContent ?? '';
  if (box) await inTab('tasks', he[box].message);
  else expect(shown).toBe('');
  // Neither beside "not everything was checked" nor under the tick is a course named.
  if (box) expect(panelOf('tasks').textContent).not.toContain(he.tasksNone.message);
  expect(!!panelOf('tasks').querySelector('.box.done')).toBe(text === 'noOpenHomework');
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['tomorrow', 1, false],
  ['in two days', 2, false],
  ['in three days', 3, true],
  ['in twelve days', 12, true],
] as const)('cards: the date of a lesson and an exam %s', async (_, days, under) => {
  const lesson = lessonAt(TODAY + days * DAYS);
  const exam = examAt(TODAY + days * DAYS);
  await next({ lessons: read([lesson]), exams: read([exam]) });
  await vi.waitFor(() => expect(card('exam')!.querySelector('b')).not.toBeNull());
  for (const [kind, at, label] of [
    ['lesson', lesson.start, he.nextLesson.message],
    ['exam', exam.start, he.nextExam.message],
  ] as const) {
    const large = card(kind)!.querySelector('b')!.textContent!;
    const date = card(kind)!.querySelector('.date')?.textContent;
    expect(card(kind)!.querySelector('.muted')!.textContent).toBe(label);
    expect(large.includes(hhmm(at)), large).toBe(!under);
    expect(date?.includes(hhmm(at)) ?? false).toBe(under);
  }
  vi.mocked(Date.now).mockRestore();
});

test('cards: an exam with no hour gets its date alone', async () => {
  const exam = { ...examAt(TODAY + 12 * DAYS), timed: false };
  await next({ exams: read([exam]) });
  await vi.waitFor(() => expect(card('exam')!.querySelector('.date')).not.toBeNull());
  expect(card('exam')!.querySelector('.date')!.textContent).not.toContain(':');
  vi.mocked(Date.now).mockRestore();
});

test('cards: a list that failed with work still shown names no course as empty', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const cache = { baseUrl, items: [openItem(TODAY + hour)], fetchedAt: TODAY };
  const tracker = { baseUrl, fetchedAt: TODAY, courses: [checked(1), checked(2)] };
  sendMessage.mockImplementation(async (message) =>
    message === 'tracker' ? { ok: true, tracker } : { ok: false, error: 'NETWORK' },
  );
  await next({ cache, tracker });
  await shows(he.nextTaskFailed.message);
  expect(textOf('tasks')).not.toContain(he.tasksNone.message);
  expect(textOf('tasks')).not.toContain(he.tasksUnknown.message);
  vi.mocked(Date.now).mockRestore();
});

test('cards: the label says "next" only beside a time that is ahead', async () => {
  const lesson = lessonAt(TODAY - hour / 2);
  await next({ lessons: read([lesson]), exams: read([]) });
  await vi.waitFor(() => expect(card('exam')!.querySelector('a')).not.toBeNull());
  expect(card('lesson')!.querySelector('.muted')!.textContent).toBe(he.lineLesson.message);
  expect(card('exam')!.querySelector('.muted')!.textContent).toBe(he.columnTest.message);
  expect(card('task')!.querySelector('.muted')!.textContent).toBe(he.lineNextTask.message);
  expect(card('task')!.textContent).toContain(he.taskWaits.message);
  vi.mocked(Date.now).mockRestore();
});

test('settings page: cancel closes the address form and forgets what was typed', async () => {
  await browser.storage.local.set({ baseUrl: 'https://moodle.colman.ac.il' });
  render(<Options />, root);
  const change = () => root.querySelector<HTMLButtonElement>('button.change');
  const cancel = () =>
    [...root.querySelectorAll('form button')].find((b) => b.textContent === he.cancel.message);
  await vi.waitFor(() => expect(change()).not.toBeNull());
  change()!.click();
  await vi.waitFor(() => expect(cancel()).toBeDefined());
  const input = root.querySelector<HTMLInputElement>('#url')!;
  input.value = 'http://x';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  // Drawn again before the submit, or it takes the address from before the typing.
  await new Promise((resolve) => setTimeout(resolve, 20));
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await shows(he.urlNotHttps.message);
  (cancel() as HTMLButtonElement).click();
  await vi.waitFor(() => expect(document.activeElement).toBe(change()));
  expect(root.querySelector('form')).toBeNull();
  expect(root.textContent).not.toContain(he.urlNotHttps.message);
  change()!.click();
  await vi.waitFor(() =>
    expect(root.querySelector<HTMLInputElement>('#url')!.value).toBe('https://moodle.colman.ac.il'),
  );
});

test('settings page: no cancel while there is nothing to go back to', async () => {
  render(<Options />, root);
  await shows(he.saveButton.message);
  expect([...root.querySelectorAll('form button')]).toHaveLength(1);
});

const pick = (tab: string) => panelOf(tab).querySelector<HTMLSelectElement>('.dates select')!;
async function byDate(tab: string, value: string, from = '', to = '') {
  await vi.waitFor(() => expect(pick(tab)).not.toBeNull());
  pick(tab).value = value;
  pick(tab).dispatchEvent(new Event('change', { bubbles: true }));
  if (value !== 'dates') return;
  const fields = () => [...panelOf(tab).querySelectorAll<HTMLInputElement>('input[type=date]')];
  await vi.waitFor(() => expect(fields()).toHaveLength(2));
  for (const [i, date] of [from, to].entries()) {
    if (!date) continue;
    fields()[i]!.value = date;
    fields()[i]!.dispatchEvent(new Event('input', { bubbles: true }));
    // The next field must see this one.
    await vi.waitFor(() => expect(panelOf(tab).querySelector('.range')).not.toBeNull());
  }
}
const rowNames = (tab: string, part = '') =>
  [...panelOf(tab).querySelectorAll(`${part} .row .title, ${part} .row .starred a`)].map((e) =>
    e.textContent!.replace(he.newMark.message, '').trim(),
  );
const said = (tab: string) => panelOf(tab).querySelector('.dates-status')!.textContent;
const amber = (tab: string) => panelOf(tab).querySelector('.dates-notice p')?.textContent;
const clearButton = (tab: string) =>
  [...panelOf(tab).querySelectorAll('button')].find(
    (b) => b.textContent === he.datesClear.message,
  )!;
const tabNumbers = () => root.querySelector('.tabs')!.textContent;
const cardsText = () => root.querySelector('.now')!.textContent;

test('tasks by date: late work stays, the count and the reasons, and the way back', async () => {
  const items = [
    popupItem(1, TODAY - 24 * hour),
    popupItem(2, TODAY + 3 * 24 * hour),
    popupItem(3, TODAY + 4 * 24 * hour),
    popupItem(4, TODAY + 50 * 24 * hour),
    popupItem(5, TODAY - 24 * hour, { actionable: false }),
  ];
  const baseUrl = 'https://moodle.example.ac.il';
  await next({ cache: { baseUrl, items, fetchedAt: TODAY } });
  const names = () => rowNames('tasks').sort();
  await vi.waitFor(() => expect(names()).toHaveLength(5));
  expect(said('tasks')).toBe('');
  const before = [cardsText(), tabNumbers()];

  await byDate('tasks', '3');
  await vi.waitFor(() => expect(names()).toEqual(['פריט 1', 'פריט 2']));
  expect(said('tasks')).toBe(`${he.searchCount.message} 2`);
  // Closed late work may be hidden, but it is counted.
  expect(clearButton('tasks').parentElement!.textContent).toContain(`${he.datesHidden.message} 3`);
  expect(amber('tasks')).toBeUndefined();
  expect([cardsText(), tabNumbers()]).toEqual(before);

  await byDate('tasks', 'month');
  await vi.waitFor(() => expect(names()).toEqual(['פריט 4']));
  expect(amber('tasks')).toContain(
    `${he.datesImportant.message} ${he.whyLate.message}, ${he.whySoon.message}.`,
  );

  await byDate('tasks', 'dates', '2030-01-01');
  await says('tasks', 'datesEmpty');
  expect([cardsText(), tabNumbers()]).toEqual(before);
  clearButton('tasks').click();
  await vi.waitFor(() => expect(names()).toHaveLength(5));
  expect(document.activeElement).toBe(pick('tasks'));
  vi.mocked(Date.now).mockRestore();
});

test('tests by date: kept across the views, with undated and appealable ones', async () => {
  const activities = [
    {
      id: 1,
      kind: 'assign',
      title: 'ישנה',
      url: 'https://x/a',
      grade: '9',
      due: TODAY - 40 * 24 * hour,
    },
    {
      id: 2,
      kind: 'assign',
      title: 'טרייה',
      url: 'https://x/b',
      grade: '8',
      due: TODAY - 24 * hour,
    },
  ];
  const test = { lecturer: '', sitting: '', solution: false, notebook: true, grade: '90' };
  const exam = (type: string, days: number) => ({ ...examAt(TODAY + days * 24 * hour), type });
  await next({
    exams: saved([exam('קרוב', 2), exam('רחוק', 20)]),
    tracker: {
      baseUrl: 'https://moodle.example.ac.il',
      fetchedAt: 1,
      courses: [course(1, { activities })],
    },
    tests: {
      readAt: TODAY,
      tests: [
        { ...test, course: 'קורס אחר', name: 'לערעור', key: 'a', appealBy: '1/2/2027' },
        { ...test, course: 'קורס אחר', name: 'בלי', key: 'b', appealBy: '' },
      ],
    },
  });
  const names = () => rowNames('tests').sort();
  await vi.waitFor(() => expect(names()).toHaveLength(6));
  const before = [cardsText(), tabNumbers()];

  await byDate('tests', '3');
  await vi.waitFor(() =>
    expect(names()).toEqual(['בלי', 'טרייה', 'לערעור', 'קרוב · מועד א'].sort()),
  );
  expect([cardsText(), tabNumbers()]).toEqual(before);

  await view('exams');
  await vi.waitFor(() => expect(names()).toEqual(['קרוב · מועד א']));
  expect(pick('tests').value).toBe('3');
  expect(pick('tests').selectedOptions[0]!.textContent).toBe(he.ahead3.message);
  await view('grades');
  await vi.waitFor(() => expect(names()).toEqual(['בלי', 'טרייה', 'לערעור'].sort()));
  expect(pick('tests').selectedOptions[0]!.textContent).toBe(he.dates3.message);

  await byDate('tests', 'dates', '2030-01-01');
  await says('tests', 'datesEmpty');
  silent('tests', 'gradesEmpty', 'testsEmpty');
  expect(amber('tests')).toContain(he.whyUndated.message);
  expect(amber('tests')).toContain(he.whyAppeal.message);
  vi.mocked(Date.now).mockRestore();
});

test('files by date: undated are hidden, star and hide work, and a search wins', async () => {
  stubLocks();
  const baseUrl = 'https://moodle.example.ac.il';
  const file = (id: number, seen?: number) => ({
    id,
    name: `קובץ ${id}`,
    module: 'resource',
    url: `${baseUrl}/mod/resource/view.php?id=${id}`,
    seen,
  });
  const items = [file(1, TODAY), file(2, TODAY - 24 * hour), file(3), file(4)];
  await browser.storage.local.set({
    searchIndex: { baseUrl, at: TODAY, courses: [{ id: 1, name: 'קורס 1', items }] },
  });
  // In the study pack with a note: removing its star asks first.
  const noted = { id: 4, course: { id: 1, name: 'קורס 1' }, name: 'קובץ 4', note: 'הערה' };
  await browser.storage.local.set({
    packs: { [baseUrl]: [{ ...noted, url: file(4).url, added: 1 }] },
  });
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  sendMessage.mockResolvedValue({ ok: false, error: 'NETWORK' });
  const changes = { at: 1, posts: [], files: [{ id: 4, title: 'קובץ 4', url: file(4).url }] };
  await withCourses([course(1, { changes })], true);
  const shownRows = () =>
    [...panelOf('files').querySelectorAll('.row')]
      .filter((r) => !r.closest('.files-list [hidden]'))
      .map((r) => r.querySelector('.starred > :last-child')!.textContent!);
  await vi.waitFor(() => expect(pick('files')).not.toBeNull());
  const numbers = tabNumbers();
  expect([...pick('files').options].map((o) => o.value)).toEqual(['all', '3', '7', '14', 'dates']);

  await byDate('files', '7');
  await vi.waitFor(() =>
    expect(shownRows()).toEqual(['קובץ 1', 'קובץ 2', `קובץ 4${he.newMark.message}`]),
  );
  await says('files', 'filesUndated');
  expect(amber('files')).toBeUndefined();
  expect(tabNumbers()).toBe(numbers);

  const button = (label: string) =>
    [...panelOf('files').querySelectorAll<HTMLButtonElement>('.row button')].find(
      (b) => b.getAttribute('aria-label') === label && !b.closest('.files-list [hidden]'),
    )!;
  button(`${he.packStar.message}: קובץ 1`).focus();
  button(`${he.packStar.message}: קובץ 1`).click();
  await vi.waitFor(() =>
    expect(button(`${he.packStar.message}: קובץ 1`).getAttribute('aria-pressed')).toBe('true'),
  );
  // The pack's row is in the hidden list: the focus stays on the star.
  expect(document.activeElement).toBe(button(`${he.packStar.message}: קובץ 1`));
  button(`${he.hide.message}: קובץ 2`).click();
  // Its row keeps its place.
  await vi.waitFor(() =>
    expect(shownRows()).toEqual([
      'קובץ 1',
      `${he.fileHidden.message} קובץ 2`,
      `קובץ 4${he.newMark.message}`,
    ]),
  );

  button(`${he.packStar.message}: קובץ 4`).click();
  await vi.waitFor(() =>
    expect(panelOf('files').querySelector('.files-list > .group .panelbox')!.textContent).toContain(
      he.packAsk.message,
    ),
  );

  const search = panelOf('files').querySelector<HTMLInputElement>('#q')!;
  search.value = 'קובץ 3';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(panelOf('files').querySelector('.dates')).toBeNull());
  expect(panelOf('files').querySelector('.search-results')!.textContent).toContain('קובץ 3');
  search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(pick('files')?.value).toBe('7'));

  await byDate('files', 'dates', '2030-01-01');
  await says('files', 'datesEmpty');
  expect(amber('files')).toContain(he.whyNew.message);
  expect(amber('files')).not.toContain(he.whyUndated.message);
  expect(tabNumbers()).toBe(numbers);
  vi.mocked(Date.now).mockRestore();
});

test('lessons by date: a short table, then the first seven days only', async () => {
  const lessons = [1, 3, 4, 8, 9, 10, 11, 12, 13].map((n) => lessonAt(TODAY + n * 24 * hour));
  await next({ lessons: saved(lessons) });
  await vi.waitFor(() => expect(pick('week')).not.toBeNull());
  expect([...pick('week').options].map((o) => o.value)).toEqual(['all', '3', '7', '14', 'dates']);
  const columns = () => dayLists().filter(([head]) => head !== he.group_later.message).length;
  const folded = () => dayLists().filter(([head]) => head === he.group_later.message).length;
  const before = [cardsText(), tabNumbers()];

  expect(pick('week').selectedOptions[0]!.textContent).toBe(he.weekAll.message);
  await byDate('week', '3');
  await vi.waitFor(() => expect(columns()).toBe(2));
  expect(folded()).toBe(0);
  expect(said('week')).toBe(`${he.searchCount.message} 2`);

  await byDate('week', '14');
  await vi.waitFor(() => expect(columns()).toBe(7));
  // What does not fit is not listed, and that is said.
  expect(folded()).toBe(0);
  await says('week', 'weekFirstDays');
  expect([cardsText(), tabNumbers()]).toEqual(before);

  await byDate('week', 'dates', '2027-01-01', '2027-01-05');
  await says('week', 'weekPast');
  await says('week', 'datesEmpty');
  vi.mocked(Date.now).mockRestore();
});

/** The closed card of a tab: what is in its summary. */
const closed = (tab: string, id: number) =>
  panelOf(tab).querySelector(`[data-course="${id}"] summary`)?.textContent ?? '';
const details = (tab: string, id: number) =>
  panelOf(tab).querySelector<HTMLDetailsElement>(`[data-course="${id}"] details`)!;

test('cards: a closed homework card says what is late, what is next and how many more', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  const work = (id: number, hours: number, extra: object = {}) => ({
    id,
    kind: 'assign',
    title: `מטלה ${id}`,
    url: `https://moodle.example.ac.il/mod/assign/view.php?id=${id}`,
    due: TODAY + hours * 3_600_000,
    status: 'טרם הוגש',
    ...extra,
  });
  await withCourses([
    course(1, { activities: [work(1, -30), work(2, 20), work(3, 400), work(4, 500)] }),
    course(2, { activities: [work(5, -200, { status: 'הוגש למתן ציון' })] }),
    course(3, { activities: [], failed: true }),
  ]);
  await vi.waitFor(() => expect(closed('tasks', 1)).toContain(`1 ${he.lineOverdue.message}`));
  expect(closed('tasks', 1)).toContain('מטלה 2');
  expect(closed('tasks', 1)).toContain(`${he.tasksMore.message} 2 ${he.tasksOpen.message}`);
  expect(closed('tasks', 2)).toContain(`${he.tasksSubmitted.message}: 1`);
  expect(closed('tasks', 3)).toContain(he.courseNotLoaded.message);

  // Open cards are remembered while the other tabs are looked at.
  details('tasks', 1).open = true;
  location.hash = 'posts';
  await new Promise((resolve) => setTimeout(resolve, 20));
  location.hash = 'tasks';
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(details('tasks', 1).open).toBe(true);
  expect(details('tasks', 2).open).toBe(false);
  vi.mocked(Date.now).mockRestore();
});

test('cards: a link with a course ID opens its card, and the ID leaves the address', async () => {
  location.hash = 'posts/2';
  await withCourses([course(1, { posts: [post(5)] }), course(2, { posts: [post(6)] })]);
  await vi.waitFor(() => expect(location.hash).toBe('#posts'));
  expect(details('posts', 2).open).toBe(true);
  expect(details('posts', 1).open).toBe(false);
  expect(document.activeElement).toBe(details('posts', 2).querySelector('summary'));
});

test.each([
  ['posts/99', '#posts'],
  // Not digits: not a course, and the address is left as it is.
  ['posts/abc', '#posts/abc'],
])('cards: #%s opens only the tab', async (hash, left) => {
  location.hash = hash;
  await withCourses([course(1, { posts: [post(5)] })]);
  await vi.waitFor(() => expect(closed('posts', 1)).not.toBe(''));
  await vi.waitFor(() => expect(location.hash).toBe(left));
  expect(details('posts', 1).open).toBe(false);
  expect(shownPanel()).toEqual(['panel-posts']);
});

test('cards: a closed card of posts names the new one first, and a marathon ahead', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  location.hash = 'posts';
  const changes = { at: 1, files: [], posts: [{ id: 2, title: 'חדשה', url: 'https://x/p' }] };
  await browser.storage.local.set({
    seen: { baseUrl: 'https://moodle.example.ac.il', courses: { 1: { since: 0, baseline: {} } } },
  });
  const posts = [
    { id: 1, title: 'ישנה יותר', at: TODAY - 1000 },
    { id: 2, title: 'חדשה', at: TODAY - 200_000_000 },
  ];
  const marathon = { id: 3, title: 'מרתון 11.1.2027', at: TODAY - 400_000_000 };
  await withCourses([course(1, { posts, changes }), course(2, { posts: [marathon] })]);
  await vi.waitFor(() => expect(closed('posts', 1)).toContain(`2 ${he.tabPosts.message}`));
  await vi.waitFor(() => expect(closed('posts', 1)).toContain('חדשה'));
  expect(closed('posts', 1)).toContain(he.newMark.message);
  expect(closed('posts', 1)).not.toContain('ישנה יותר');
  expect(closed('posts', 2)).toContain(`${he.cardMarathon.message} מחר`);
  vi.mocked(Date.now).mockRestore();
});

test('cards: a closed tests card says the next exam, the grades and a near appeal', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(TODAY);
  location.hash = 'tests';
  const graded = (id: number, grade: string) => ({
    id,
    kind: 'assign',
    title: `עבודה ${id}`,
    url: `https://moodle.example.ac.il/mod/assign/view.php?id=${id}`,
    grade,
    max: '100',
  });
  await browser.storage.local.set({
    seen: { baseUrl: 'https://moodle.example.ac.il', courses: { 1: { since: 0, baseline: {} } } },
    exams: { readAt: TODAY, items: [{ ...examAt(TODAY + 48 * 3_600_000), course: 'קורס 1' }] },
    tests: {
      readAt: TODAY,
      tests: [
        {
          key: 'a',
          course: 'קורס 1',
          name: 'מבחן אמצע',
          lecturer: '',
          sitting: '',
          grade: '70',
          appealBy: '15/01/2027',
          notebook: false,
          solution: false,
        },
      ],
    },
  });
  await withCourses([
    course(1, { activities: [graded(1, '90'), graded(2, 'עבר')] }),
    course(2, { activities: [graded(3, 'עבר')] }),
  ]);
  await vi.waitFor(() => expect(closed('tests', 1)).toContain(`${he.columnTest.message}: `));
  await vi.waitFor(() =>
    expect(closed('tests', 1)).toContain(
      `2 ${he.testsGrades.message} · 1 ${he.gradesWithout.message}`,
    ),
  );
  expect(closed('tests', 1)).toContain(`${he.cardAppeal.message}`);
  // No numeric grade: nothing is counted as one.
  expect(closed('tests', 2)).toContain(`1 ${he.gradesWithout.message}`);
  expect(closed('tests', 2)).not.toContain(he.testsGrades.message);
  expect(closed('tests', 2)).not.toContain(he.gradesCountOne.message);
  vi.mocked(Date.now).mockRestore();
});

const examView = async (storage: object, hash = 'week/exams') => {
  location.hash = hash;
  await next(storage);
};
const examTiles = () => [...panelOf('week').querySelectorAll<HTMLAnchorElement>('.cal a.exam')];
const viewChips = () =>
  [...panelOf('week').querySelectorAll('.viewbar .chip')].map((c) => [
    c.textContent,
    c.getAttribute('href'),
    c.getAttribute('aria-current'),
  ]);
const pickDates = (value: string) => {
  const select = panelOf('week').querySelector('select')!;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
};

test('exam calendar: a link per exam with its words, and a dashed late sitting', async () => {
  const sooner = { ...examAt(TODAY + 24 * hour), was: { ...examAt(TODAY), at: TODAY } };
  const later = { ...examAt(TODAY + 240 * hour), type: 'עבודה', sitting: 'ב', timed: false };
  await examView({ exams: saved([later, sooner]) });
  await vi.waitFor(() => expect(examTiles()).toHaveLength(2));
  const [first, second] = examTiles();
  expect(first!.getAttribute('href')).toBe('#tests/exams');
  expect(first!.className).toBe('exam none');
  expect(first!.getAttribute('aria-label')).toMatch(
    // In the order on screen, so that the name holds the visible text.
    new RegExp(`^קורס במבחן, ${he.nextSitting.message} א, 10:00, .*מבחן, .*מחר$`),
  );
  expect(first!.getAttribute('aria-label')).toContain(he.examDateChanged.message);
  // One mark: the change, not also "tomorrow".
  expect([...first!.querySelectorAll('.pill')].map((p) => p.textContent)).toEqual([
    he.examDateChanged.message,
  ]);
  expect(second!.className).toBe('exam none late');
  expect(second!.textContent).toContain(he.examCalNoHour.message);
  // Two types ahead in one course: each is named.
  expect(second!.textContent).toContain('עבודה');
  expect(panelOf('week').querySelector('.free')!.textContent).toBe(
    `8 ${he.examCalDaysOff.message}`,
  );
  expect(viewChips()).toEqual([
    [he.weekLessons.message, '#week', null],
    [he.weekExams.message, '#week/exams', 'true'],
    [he.weekSemester.message, '#week/semester', null],
  ]);
  vi.mocked(Date.now).mockRestore();
});

test('exam calendar: a matched course opens its card, and one type is not said', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const tracker = {
    baseUrl,
    fetchedAt: TODAY,
    courses: [{ id: 5, name: 'קורס במבחן', activities: [] }],
  };
  await examView({ tracker, exams: saved([examAt(TODAY + 240 * hour)]) });
  await vi.waitFor(() => expect(examTiles()[0]?.getAttribute('href')).toBe('#tests/exams/5'));
  expect(examTiles()[0]!.querySelectorAll('.when')).toHaveLength(1);
  vi.mocked(Date.now).mockRestore();
});

test('exam calendar: the weeks follow its own days filter', async () => {
  const exams = saved([examAt(TODAY + 48 * hour), examAt(TODAY + 960 * hour)]);
  await examView({ exams }, 'week');
  await vi.waitFor(() => expect(viewChips()[1]?.[0]).toBe(he.weekExams.message));
  await goTo('week/exams');
  await vi.waitFor(() => expect(examTiles()).toHaveLength(2));
  expect(panelOf('week').querySelector('.weeks-off')).not.toBeNull();
  pickDates('14');
  await vi.waitFor(() => expect(examTiles()).toHaveLength(1));
  expect(panelOf('week').querySelectorAll('.cal > li')).toHaveLength(7);
  // The lessons view has its own choice; back here, this one is still on.
  await goTo('week');
  await vi.waitFor(() => expect(panelOf('week').querySelector('.cal')).toBeNull());
  await goTo('week/exams');
  await vi.waitFor(() => expect(examTiles()).toHaveLength(1));
  pickDates('dates');
  await vi.waitFor(() => expect(panelOf('week').querySelector('input')).not.toBeNull());
  for (const input of panelOf('week').querySelectorAll('input')) {
    input.value = '2001-01-01';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await says('week', 'datesEmpty');
  expect(panelOf('week').querySelector('.cal')).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['not loaded', undefined, ['examsMissing', 'calLoadExams'], 0],
  ['none ahead', saved([]), ['examsEmpty'], 0],
  ['all past', saved([examAt(TODAY - 72 * hour)]), ['nextExamsPast', 'calLoadExams'], 0],
  [
    'old',
    saved([examAt(TODAY + 240 * hour)], { readAt: TODAY - 31 * 24 * hour }),
    ['nextOld', 'calLoadExams', 'testsReadAt'],
    1,
  ],
  [
    'unreadable',
    saved([examAt(TODAY + 240 * hour)], { unreadable: true }),
    ['nextUnreadable', 'calLoadExams'],
    1,
  ],
] as const)('exam calendar: exams %s', async (_, exams, texts, count) => {
  await examView({ ...(exams && { exams }) });
  for (const key of texts) await says('week', key);
  expect(examTiles()).toHaveLength(count);
  expect(!!panelOf('week').querySelector('.cal')).toBe(count > 0);
  // Lessons have no say here, and the alert about the exams is for the other tabs.
  silent('week', 'weekMissing');
  expect(root.querySelector('.alerts')).toBeNull();
  if (count === 0) expect(textOf('week')).not.toContain(he.examCalWeeksOff.message);
  // An old list can't prove that nothing is ahead.
  if (texts[0] === 'nextExamsPast') silent('week', 'examsEmpty');
  vi.mocked(Date.now).mockRestore();
});

test('exam calendar: not connected shows the connect box', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await examView({ exams: saved([examAt(TODAY + 240 * hour)]) });
  await says('week', 'examCalConnectHint');
  expect(examTiles()).toHaveLength(0);
  silent('week', 'weekConnectHint', 'examsMissing');
  vi.mocked(Date.now).mockRestore();
});

/** A course with a post test on 17.1 and a task test on 24.1. */
const toldTracker = (baseUrl = 'https://moodle.example.ac.il') => ({
  baseUrl,
  fetchedAt: TODAY,
  courses: [
    {
      id: 5,
      name: 'קורס לדוגמה',
      posts: [{ id: 7, title: 'בוחן 2 נדחה ל-17.1', at: TODAY }],
      activities: [
        {
          id: 8,
          kind: 'quiz',
          title: 'בוחן 3',
          url: `${baseUrl}/mod/quiz/view.php?id=8`,
          due: Date.parse('2027-01-24T23:59:00+02:00'),
        },
      ],
    },
  ],
});
const POST_URL = 'https://moodle.example.ac.il/mod/forum/discuss.php?d=7';

test('exam calendar: tests from Moodle are marked, and open their source', async () => {
  await examView({ tracker: toldTracker(), exams: saved([examAt(TODAY + 960 * hour)]) });
  await vi.waitFor(() => expect(examTiles()).toHaveLength(3));
  const [post, task] = examTiles();
  expect(post!.getAttribute('href')).toBe(POST_URL);
  expect(post!.getAttribute('target')).toBe('_blank');
  expect(post!.className).toContain('exam told');
  expect(post!.textContent).toContain(`בוחן 2\u00a0· ${he.toldNoHour.message}`);
  expect(post!.textContent).toContain(he.toldPost.message);
  expect(post!.getAttribute('aria-label')).toMatch(
    new RegExp(
      `^קורס לדוגמה, בוחן 2, ${he.toldNoHour.message}, ${he.toldPost.message}, .*17.*, ${he.opensNewTab.message}$`,
    ),
  );
  expect(task!.textContent).toContain(`${he.toldBy.message} 23:59`);
  expect(task!.textContent).toContain(he.toldTask.message);
  silent('week', 'toldOnly', 'examsMissing');
  vi.mocked(Date.now).mockRestore();
});

test('exam calendar: without the list of מידע-נט only the Moodle tests, and nothing is free', async () => {
  const tracker = toldTracker();
  tracker.courses[0]!.posts[0]!.title = 'בוחן 2 ב-14.3';
  await examView({ tracker });
  await says('week', 'toldOnly');
  await says('week', 'calLoadExams');
  expect(examTiles()).toHaveLength(2);
  await says('week', 'examCalWeeksUnknown');
  silent('week', 'examsMissing', 'examCalDaysOff');
  expect(line()).toContain(`${he.nextExam.message}${he.examWaits.message}`);
  expect(line()).not.toContain(he.toldPost.message);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['unreadable', saved([], { unreadable: true }), 'lineOld'],
  ['all over', saved([examAt(TODAY - 240 * hour)]), 'lineExamsPast'],
] as const)('a list of מידע-נט that is %s: no free days, and a warning', async (_, exams, mark) => {
  const tracker = toldTracker();
  tracker.courses[0]!.posts[0]!.title = 'בוחן 2 ב-14.3';
  await examView({ tracker, exams });
  await says('week', 'examCalWeeksUnknown');
  silent('week', 'examCalDaysOff');
  expect(panelOf('week').querySelector('.free')).toBeNull();
  const card = root.querySelector('.tile.exam')!;
  expect(card.textContent).toContain(he.toldTask.message);
  expect(card.querySelector('.pill.warn')!.textContent).toBe(he[mark].message);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['later', 960, true],
  ['earlier', 24, false],
] as const)('next exam card: an exam of מידע-נט that is %s', async (_, hours, told) => {
  await next({ tracker: toldTracker(), exams: saved([examAt(TODAY + hours * hour)]) });
  await vi.waitFor(() => expect(line()).toContain(he.nextExam.message));
  const card = root.querySelector('.tile.exam')!;
  const link = card.querySelector('a.main')!;
  expect(card.textContent!.includes(he.toldPost.message)).toBe(told);
  expect(link.getAttribute('href')).toBe(told ? POST_URL : '#tests/exams');
  expect(link.getAttribute('target')).toBe(told ? '_blank' : null);
  if (told) {
    expect(card.querySelector('b')!.textContent).not.toContain(':');
    expect(card.querySelector('.pill.warn')).toBeNull();
  }
  vi.mocked(Date.now).mockRestore();
});

async function recordings(answer: (course: number) => string | 'out' | 'down', count = 2) {
  const baseUrl = 'https://moodle.example.ac.il';
  const courses = Array.from({ length: count }, (_, i) => i + 1).map((id) => ({
    id,
    name: `קורס ${id}`,
    activities: [],
    posts: [],
  }));
  const fetched = vi.fn(async (url: string) => {
    const reply = answer(Number(new URL(url).searchParams.get('courseid')));
    if (reply === 'down') throw new Error('offline');
    const type = reply === 'out' ? 'opaqueredirect' : 'basic';
    return { type, ok: true, text: async () => reply } as Response;
  });
  vi.stubGlobal('fetch', fetched);
  location.hash = '#recordings';
  const tracker = { baseUrl, fetchedAt: TODAY, courses };
  // The worker is well, so a notice about the login can only be the tab's own.
  await next({ tracker }, { ok: true, tracker, cache: { baseUrl, items: [], fetchedAt: TODAY } });
  const card = (id: number) => panelOf('recordings').querySelector(`[data-course="${id}"]`);
  const update = () => panelOf('recordings').querySelector<HTMLButtonElement>('.read-line button')!;
  return { fetched, card, update };
}
const videos = (count = 1, total = count) =>
  videosList(
    Array.from({ length: count }, () => ['C (05-01-2027) - shared', '1:00:00', 'x']),
    total,
    1,
    1,
  );
const NONE = '<body id="page-blocks-video-videoslist"></body>';
const settled = () => inTab('recordings', he.recReadAt.message);

test('recordings: none, a count that does not match, and downloading only where there is a link', async () => {
  const { card } = await recordings((id) => (id === 1 ? videos(1, 3) : NONE));
  await settled();
  expect(card(1)!.textContent).toContain(he.recCountOne.message);
  expect(card(1)!.textContent).toContain(he.recPartly.message);
  expect(card(2)!.textContent).toContain(he.recNoneCourse.message);
  expect(card(2)!.querySelector('details')).toBeNull();
  const link = card(1)!.querySelector('.row a')!;
  expect(link.getAttribute('aria-label')).toMatch(`${he.recShared.message}: `);
  // Only the lessons that have a link can be downloaded.
  expect(card(1)!.querySelectorAll('.row button')).toHaveLength(1);
  vi.unstubAllGlobals();
  vi.mocked(Date.now).mockRestore();
});

test('recordings: a refused access to the video server says so, and nothing is opened', async () => {
  const { card } = await recordings((id) => (id === 1 ? videos() : NONE));
  await settled();
  contains.mockResolvedValue(false);
  request.mockResolvedValue(false);
  const create = vi.spyOn(browser.tabs, 'create');
  const press = (name: string) =>
    [...card(1)!.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
  press(he.recDownload.message);
  await inTab('recordings', he.recAccess.message);
  expect(request).not.toHaveBeenCalled();
  press(he.handContinue.message);
  expect(request).toHaveBeenCalledWith({
    origins: ['https://colmanstreaming.openapp.co.il/*'],
  });
  await inTab('recordings', he.recRefused.message);
  expect(create).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.mocked(Date.now).mockRestore();
});

test('recordings: a failed update keeps the list and its time, then logged out', async () => {
  let reply: (id: number) => string = (id) => (id === 1 ? videos() : NONE);
  const { card, update, fetched } = await recordings((id) => reply(id));
  await settled();
  const read = panelOf('recordings').querySelector('.read-line')!.textContent;
  reply = () => 'down';
  vi.mocked(Date.now).mockReturnValue(TODAY + hour);
  update().click();
  await inTab('recordings', he.recUpdateFailed.message);
  expect(card(1)!.textContent).toContain(he.recCountOne.message);
  expect(card(2)!.textContent).toContain(he.recNoneCourse.message);
  expect(panelOf('recordings').querySelector('.read-line')!.textContent).toBe(read);
  fetched.mockClear();
  reply = () => 'out';
  update().click();
  await inTab('recordings', he.notLoggedIn.message);
  // After the first refusal nothing more is asked.
  expect(fetched).toHaveBeenCalledOnce();
  expect(card(1)!.textContent).toContain(he.recCountOne.message);
  vi.unstubAllGlobals();
  vi.mocked(Date.now).mockRestore();
});

test('recordings: a changed page is never "none", and a failed course stays under a filter', async () => {
  const { card, fetched } = await recordings(
    (id) => (id === 2 ? '<body></body>' : id === 1 ? videos() : NONE),
    7,
  );
  await settled();
  // Instant answers: a course must not be read again, and a notice not lost.
  await new Promise((done) => setTimeout(done, 200));
  expect(fetched).toHaveBeenCalledTimes(7);
  expect(textOf('recordings')).toContain(he.recChanged.message);
  expect(card(2)!.textContent).toContain(he.courseNotLoaded.message);
  expect(card(2)!.textContent).not.toContain(he.recNoneCourse.message);
  const select = panelOf('recordings').querySelector('select')!;
  select.value = '3';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(card(1)!.textContent).toContain(he.recCountOne.message));
  vi.setSystemTime(TODAY);
  select.value = 'month';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(card(2)).not.toBeNull());
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.mocked(Date.now).mockRestore();
});

test('the header leads to asking a lecturer, from every tab', async () => {
  await withCourses([course(1, { posts: [] })]);
  const link = root.querySelector('header .ask-entry')!;
  expect(link.getAttribute('href')).toBe('#posts/help');
  expect(link.textContent).toBe(he.askEntry.message);
  location.hash = 'posts/help';
  await inTab('posts', he.askWhom.message);
});

/** Each section of the week: its heading, then its cards. */
const dayLists = () =>
  [...panelOf('week').querySelectorAll('.sem section')].map((s) => [
    s.querySelector('h3')!.textContent,
    ...[...s.querySelectorAll('li')].map((l) => l.textContent),
  ]);

test('lessons by day: days and hours in order, today and tomorrow marked', async () => {
  const lesson = (hours: number, more: object = {}) => ({
    ...lessonAt(TODAY + hours * hour),
    ...more,
  });
  await next({
    lessons: saved([
      lesson(50, { title: 'ג', room: '305ב' }),
      lesson(26, { title: 'ב' }),
      lesson(2, { title: 'ב', room: '204' }),
      lesson(0, { title: 'א', start: TODAY - hour, room: '' }),
      lesson(2, { title: 'א', room: '', end: TODAY + 4 * hour }),
    ]),
  });
  await vi.waitFor(() => expect(dayLists()).toHaveLength(3));
  const [today, tomorrow, third] = dayLists();
  expect(today![0]).toBe(`יום א׳, 10 בינו׳${he.group_today.message}`);
  expect(tomorrow![0]).toBe('יום ב׳, 11 בינו׳ מחר');
  expect(third![0]).toBe('יום ג׳, 12 בינו׳');
  expect(today!.slice(1)).toEqual([
    // Sunday lessons are by Zoom.
    `09:00–11:00אZoom${he.meetingNow.message}`,
    // The same hour: the one that ends first.
    `12:00–13:00ב${he.roomNumber.message} 204 · Zoom`,
    '12:00–14:00אZoom',
  ]);
  // Only a bare number gets the word.
  expect(third![1]).toBe('12:00–13:00ג305ב');
  expect(textOf('week')).toContain(
    `${he.lessonsNoMoodle.message} א, ב, ג. ${he.lessonsNoMoodleHint.message}`,
  );
  vi.mocked(Date.now).mockRestore();
});

test('lessons by day: later ones in one last section, by time; no footer line when all match', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const posts = [{ id: 7, title: 'ביטול שיעור 25.1.2027', at: TODAY }];
  const courses = [{ id: 1, name: 'שיעור לדוגמה', activities: [], posts }];
  await browser.storage.local.set({ tracker: { baseUrl, fetchedAt: TODAY, courses } });
  sendMessage.mockReturnValue(new Promise(() => {}));
  const day = 24 * hour;
  await next({ lessons: saved([1, 15].map((n) => lessonAt(TODAY + n * day))) });
  await vi.waitFor(() => expect(dayLists()).toHaveLength(2));
  const [, later] = dayLists();
  expect(later![0]).toBe(he.group_later.message);
  expect(later![1]).toContain('25 בינו׳10:00–11:00');
  silent('week', 'lessonsNoMoodle');
  vi.mocked(Date.now).mockRestore();
});

test('lessons by day: the Zoom link is named with its day and hour', async () => {
  const baseUrl = 'https://moodle.example.ac.il';
  const courses = [{ id: 1, name: 'שיעור לדוגמה', activities: [], posts: [] }];
  await browser.storage.local.set({ tracker: { baseUrl, fetchedAt: TODAY, courses } });
  sendMessage.mockReturnValue(new Promise(() => {}));
  // Sunday lessons are by Zoom.
  await next({ lessons: saved([lessonAt(TODAY + 2 * hour)]) });
  await vi.waitFor(() =>
    expect(panelOf('week').querySelector('.sem li a[aria-label]')?.getAttribute('aria-label')).toBe(
      `${he.zoomPage.message}: שיעור לדוגמה, יום א׳, 10 בינו׳, 12:00`,
    ),
  );
  vi.mocked(Date.now).mockRestore();
});

test('lessons by day: the later section follows time across courses, and is absent when empty', async () => {
  const day = 24 * hour;
  const lesson = (title: string, n: number) => ({ ...lessonAt(TODAY + n * day), title });
  await next({ lessons: saved([lesson('א', 1), lesson('ג', 20), lesson('ב', 15)]) });
  await vi.waitFor(() => expect(dayLists()).toHaveLength(2));
  expect(
    dayLists()[1]!
      .slice(1)
      .map((text) => text!.replace(/.*11:00/, '')),
  ).toEqual([`ב${he.roomNumber.message} 101`, `ג${he.roomNumber.message} 101`]);
  await browser.storage.local.set({ lessons: saved([lesson('א', 1)]) });
  await vi.waitFor(() => expect(dayLists()).toHaveLength(1));
  vi.mocked(Date.now).mockRestore();
});

const semLesson = (course: string, more: object = {}) => ({
  semester: 'ב',
  course,
  tutorial: false,
  online: false,
  day: 1,
  from: '09:00',
  to: '11:00',
  room: '101',
  site: 'קמפוס',
  overlap: false,
  ...more,
});
const semView = async (items?: object[], extra: object = {}) => {
  location.hash = 'week/semester';
  await next(items ? { semesters: saved(items, extra) } : {});
};
const columns = () =>
  [...panelOf('week').querySelectorAll('.sem section')].map((s) => [
    s.querySelector('h3')!.textContent,
    ...[...s.querySelectorAll('li')].map((l) => l.textContent),
  ]);
const semChips = () => [
  ...panelOf('week').querySelectorAll<HTMLButtonElement>('.viewbar button.chip'),
];

test('semester view: opens on ב, by day and hour, one colour per course', async () => {
  await semView([
    semLesson('אלגברה', { semester: 'א' }),
    semLesson('בדיות', { from: '12:00', to: '14:00', tutorial: true, room: '', overlap: true }),
    semLesson('בדיות', { day: 0, online: true }),
    semLesson('לוגיקה', { day: 1, room: '7' }),
    semLesson('סדנה', { day: 3, from: undefined, to: undefined }),
    semLesson('פרויקט', { day: undefined, from: undefined, to: undefined }),
  ]);
  await vi.waitFor(() => expect(columns()).toHaveLength(3));
  expect(columns()).toEqual([
    ['יום א׳', `09:00–11:00בדיות${he.semOnline.message}`],
    [
      'יום ב׳',
      '09:00–11:00לוגיקה7',
      `12:00–14:00בדיות${he.semTutorial.message} · ${he.semNoRoom.message}${he.semOverlap.message}`,
    ],
    [he.semNoHours.message, 'סדנהיום ד׳', 'פרויקט'],
  ]);
  const colourOf = [...panelOf('week').querySelectorAll('.sem li')].map((l) => l.className);
  expect(colourOf[0]).toMatch(/^item c\d$/);
  expect(colourOf[2]).toBe(colourOf[0]);
  expect(colourOf[1]).not.toBe(colourOf[0]);
  expect(semChips().map((c) => [c.textContent, c.getAttribute('aria-current')])).toEqual([
    [he.semA.message, null],
    [he.semB.message, 'true'],
  ]);
  expect(viewChips()[2]).toEqual([he.weekSemester.message, '#week/semester', 'true']);
  expect((await browser.storage.local.get('courseColors')).courseColors).toBeUndefined();
  semChips()[0]!.click();
  await vi.waitFor(() => expect(columns()).toEqual([['יום ב׳', '09:00–11:00אלגברה101']]));
  vi.mocked(Date.now).mockRestore();
});

test('semester view: falls back to א, an empty semester, no rooms said once', async () => {
  await semView([
    semLesson('אלגברה', { semester: 'א', room: '' }),
    semLesson('לוגיקה', { semester: 'א', room: '', day: 2, site: 'אחר' }),
  ]);
  await vi.waitFor(() => expect(columns()).toHaveLength(2));
  expect(semChips()[0]!.getAttribute('aria-current')).toBe('true');
  // Two sites in the semester: each is named.
  expect(columns()[0]![1]).toBe('09:00–11:00אלגברהקמפוס');
  silent('week', 'semNoRoom');
  await says('week', 'semNoRooms');
  semChips()[1]!.click();
  await says('week', 'semEmptyB');
  expect(panelOf('week').querySelector('.sem')).toBeNull();
  vi.mocked(Date.now).mockRestore();
});

test('semester view: never loaded, the button loads the list, and the focus follows', async () => {
  const tabs = examTabs();
  await semView();
  await says('week', 'semMissing');
  expect(semChips()).toHaveLength(0);
  const load = panelOf('week').querySelector<HTMLButtonElement>('.box .primary')!;
  load.focus();
  load.click();
  load.click();
  const line = () => panelOf('week').querySelector('[data-line="semesters-main"]')!;
  await vi.waitFor(() => expect(line().textContent).toBe(he.semWorking.message));
  expect(line().getAttribute('role')).toBe('status');
  expect(load.getAttribute('aria-disabled')).toBe('true');
  await vi.waitFor(() =>
    expect(tabs.sendMessage).toHaveBeenLastCalledWith(
      7,
      expect.objectContaining({ load: 'semesters' }),
    ),
  );
  expect(tabs.create).toHaveBeenCalledTimes(1);
  await browser.storage.local.set({ semesters: saved([semLesson('אלגברה')]) });
  await vi.waitFor(() => expect(load.isConnected).toBe(false));
  tabs.answer('loaded');
  await vi.waitFor(() => expect(line().textContent).toBe(he.semDone.message));
  await vi.waitFor(() => expect(document.activeElement).toBe(line()));
  expect(tabs.remove).toHaveBeenCalledWith(7);
  vi.mocked(Date.now).mockRestore();
});

test('semester view: an unreadable or old list keeps the week, with a notice', async () => {
  await semView([semLesson('אלגברה')], { unreadable: true });
  await says('week', 'nextUnreadable');
  expect(columns()).toHaveLength(1);
  expect(panelOf('week').textContent).toContain(he.semUpdate.message);
  // A first read that failed is not "never loaded".
  await browser.storage.local.set({ semesters: saved([], { unreadable: true }) });
  await says('week', 'semFailed');
  await browser.storage.local.set({
    semesters: saved([semLesson('אלגברה')], { readAt: TODAY - 31 * 24 * hour }),
  });
  await says('week', 'nextOld');
  silent('week', 'nextUnreadable');
  expect(columns()).toHaveLength(1);
  vi.mocked(Date.now).mockRestore();
});

const rowOf = (course: string, grade: string, more: object = {}) => ({
  semester: 'שנה א',
  course,
  kind: 'שעור',
  sitting: '1',
  grade,
  appealBy: '',
  ...more,
});
const gradesSaved = (items: object[], more: object = {}) => ({
  courseGrades: { items, readAt: TODAY, ...more },
  tracker: {
    baseUrl: 'https://moodle.example.ac.il',
    fetchedAt: TODAY,
    courses: [{ id: 1, name: 'אלגברה', fullName: '2027 א אלגברה', activities: [] }],
  },
});
const gradesBox = () =>
  [...panelOf('tests').querySelectorAll('.box .primary')].map((b) => b.textContent);

test('course grades: never loaded, then a failed first reading; not repeated under all', async () => {
  location.hash = 'tests/grades';
  await next({});
  await says('tests', 'courseGradesMissing');
  expect(gradesBox()).toContain(he.courseGradesLoad.message);
  silent('tests', 'gradesEmpty');
  await browser.storage.local.set({
    courseGrades: { items: [], readAt: TODAY, unreadable: true },
  });
  await says('tests', 'courseGradesFailed');
  silent('tests', 'gradesEmpty', 'nextUnreadable');
  await view('');
  silent('tests', 'courseGradesFailed', 'courseGradesMissing', 'testsEmpty');
  vi.mocked(Date.now).mockRestore();
});

test('course grades: all "not yet" are only counted, and then "no grades" may be said', async () => {
  location.hash = 'tests/grades';
  await next({
    ...gradesSaved([rowOf('אלגברה', 'טרם'), rowOf('אלגברה', '')]),
    tests: { tests: [], readAt: TODAY },
  });
  await vi.waitFor(() =>
    expect(textOf('tests')).toContain(
      `${he.courseGradesInList.message} 2 ${he.courseGradesWithout.message}`,
    ),
  );
  expect(panelOf('tests').querySelector('.more-grades, .tests-part')).toBeNull();
  expect(panelOf('tests').querySelector('.read-at button')!.textContent).toBe(
    he.courseGradesUpdate.message,
  );
  // One line that says when מידע-נט was read, beside the button that reads it again.
  expect(panelOf('tests').querySelectorAll('.read-at')).toHaveLength(1);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['old', { readAt: TODAY - 31 * 24 * hour }, 'courseGradesOld'],
  ['unreadable', { unreadable: true }, 'nextUnreadable'],
] as const)('course grades: %s data, in the card and in the fold', async (_, more, notice) => {
  location.hash = 'tests';
  await next(
    gradesSaved(
      [
        rowOf('אלגברה', '88'),
        rowOf('אלגברה', 'זכוי', { semester: 'שנה ב' }),
        rowOf('לא ב-Moodle', '70'),
      ],
      more,
    ),
  );
  await says('tests', notice);
  const card = panelOf('tests').querySelector('[data-course="1"]')!;
  expect(card.querySelector('summary')!.textContent).toContain(`${he.courseGradeOne.message} 88`);
  expect(card.querySelector('.part h3')!.textContent).toBe(he.courseGradesTitle.message);
  // Rows of two semesters say which is which.
  expect(card.querySelector('.part')!.textContent).toContain('שנה ב');
  // The fold is in both views, so their numbers agree.
  expect(panelOf('tests').querySelectorAll('.more-grades')).toHaveLength(1);
  await view('grades');
  const fold = await element('#panel-tests .more-grades');
  expect(fold.hasAttribute('open')).toBe(false);
  expect(fold.querySelector('summary')!.textContent).toBe(`${he.courseGradesExtra.message} (1)`);
  await says('tests', notice);
  vi.mocked(Date.now).mockRestore();
});

test.each([
  ['dashboard', () => <Dashboard />],
  ['popup', () => <App />],
])('%s: saved data that cannot be shown gives a way out, not a blank page', async (_, page) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
  const baseUrl = 'https://moodle.example.ac.il';
  // Another shape than this version writes.
  const bad = { baseUrl, fetchedAt: 1, items: 5, courses: 5 };
  const kept = { ownTasks: { [baseUrl]: [] }, packs: {}, hidden: {}, scores: {}, askSent: {} };
  await browser.storage.local.set({ baseUrl, cache: bad, tracker: bad, ...kept });
  render(page(), root);
  await shows(he.brokenTitle.message);
  expect(root.textContent).toContain(he.brokenKept.message);
  root.querySelector<HTMLButtonElement>('button.primary')!.click();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  const left = Object.keys(await browser.storage.local.get(null));
  expect(left.sort()).toEqual(['baseUrl', ...Object.keys(kept)].sort());
});

test.each([
  ['dashboard', () => <Dashboard />],
  ['popup', () => <App />],
])('%s: a first read that fails does not say "loading" for ever', async (_, page) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await browser.storage.local.set({
    baseUrl: 'https://moodle.example.ac.il',
    exams: { items: 5, readAt: 1 },
  });
  render(page(), root);
  await shows(he.brokenTitle.message);
});

test('settings right after connecting Moodle: what to do next; on later visits the usual order', async () => {
  let granted = false;
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi') && granted);
  request.mockImplementation(async () => (granted = true));
  render(<Options />, root);
  await shows(he.saveButton.message);
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await shows(he.moodleConnected.message);
  const [reminders, display, moodle, yedion] = [
    he.settingsReminders.message,
    he.settingsDisplay.message,
    he.settingsConnection.message,
    he.settingsYedion.message,
  ];
  expect(headings()).toEqual([yedion, reminders, display, moodle]);
  const open = root.querySelector('main > .card a.primary')!;
  expect(open.getAttribute('href')).toBe('dashboard.html');
  await vi.waitFor(() => expect(document.activeElement).toBe(open));

  render(null, root);
  render(<Options />, root);
  await vi.waitFor(() => expect(headings()).toEqual([reminders, display, moodle, yedion]));
  expect(root.textContent).not.toContain(he.moodleConnected.message);
});

test('popup without מידע-נט says where the exams will be', async () => {
  contains.mockImplementation(async ({ origins }) => !origins[0].includes('wwwi'));
  await browser.storage.local.set({ baseUrl: 'https://moodle.colman.ac.il' });
  render(<App />, root);
  await shows(he.connectLine.message);
  const link = [...root.querySelectorAll('a')].find((a) =>
    a.textContent!.startsWith(he.connectLine.message),
  )!;
  expect(link.getAttribute('href')).toMatch(/dashboard\.html#week$/);
});

test.each([
  ['assign', true],
  ['quiz', false],
])('top card: handing in is offered for an assignment, not a %s', async (kind, offered) => {
  const activity = {
    id: 5,
    kind,
    title: 'עבודה',
    url: `https://moodle.example.ac.il/mod/${kind}/view.php?id=5`,
    status: 'טרם הוגש',
    due: TODAY + 24 * hour,
  };
  await next({
    tracker: {
      baseUrl: 'https://moodle.example.ac.il',
      fetchedAt: TODAY,
      courses: [course(1, { activities: [activity] })],
    },
  });
  await vi.waitFor(() => expect(card('task')!.textContent).toContain('עבודה'));
  const hand = card('task')!.querySelector('a.zoom');
  expect(hand?.getAttribute('href')).toBe(offered ? '#tasks/1' : undefined);
  expect(hand?.textContent).toBe(offered ? he.handButton.message : undefined);
  vi.mocked(Date.now).mockRestore();
});

test('marking everything as seen is a quiet button', async () => {
  const changes = { at: 1, files: [], posts: [{ id: 3, url: 'https://x/3', title: 'חדש' }] };
  await withCourses([course(1, { posts: [], changes })]);
  await vi.waitFor(() =>
    expect(root.querySelector('header button.seen')!.className).toBe('quiet seen'),
  );
});
