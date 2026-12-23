import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App as Dashboard } from '../../entrypoints/dashboard/App';
import { Options } from '../../entrypoints/options/Options';
import { App } from '../../entrypoints/popup/App';
import { toItem } from '../../lib/items';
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
  render(<Dashboard />, root);
  await shows(he.notLoggedIn.message);
  await shows('בוחן לדוגמה');
  expect(sendMessage).toHaveBeenCalledWith('tracker');
  expect(root.querySelectorAll('th')).toHaveLength(5);
  expect([...root.querySelectorAll('tbody td')].slice(2).map((td) => td.textContent)).toEqual([
    '—',
    '—',
    '8 / 10',
    'מטלה',
    he.type_assign.message,
    '—',
    '—',
    '7',
  ]);
  expect(root.querySelector('tbody bdi')!.getAttribute('dir')).toBe('ltr');
  expect(root.textContent).toContain(he.courseFailed.message);
  expect(root.querySelectorAll('h2')).toHaveLength(2);
  expect([...root.querySelectorAll('p bdi')].map((b) => b.textContent)).toEqual(['קורס ריק']);
  expect(root.textContent).toContain(he.emptyCourses.message);
  expect(root.textContent).not.toContain(he.noActivities.message);
});
