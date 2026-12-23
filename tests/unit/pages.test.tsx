import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App as Dashboard } from '../../entrypoints/dashboard/App';
import { Options } from '../../entrypoints/options/Options';
import { App } from '../../entrypoints/popup/App';
import { toItem } from '../../lib/moodle/items';
import timeline from '../fixtures/timesort-60d.json';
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
  expect(root.querySelectorAll('section:not(.tests, .grade-posts) h2 a')).toHaveLength(2);
  const empty = [...root.querySelectorAll('section.card:not(.grade-posts) li a')];
  expect(empty.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['קורס ריק', `${baseUrl}/course/view.php?id=3`],
  ]);
  expect(root.textContent).toContain(`${he.emptyCourses.message} (1)`);
  expect(root.textContent).not.toContain(he.noActivities.message);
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
