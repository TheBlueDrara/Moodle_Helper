import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { Search, useSearchList } from '../../entrypoints/dashboard/Search';
import he from '../../public/_locales/he/messages.json';

const BASE = 'https://moodle.example.ac.il';
const page = (id: number) => `${BASE}/course/view.php?id=${id}`;
const sendMessage = vi.fn();
let root: HTMLElement;

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  sendMessage.mockReset().mockReturnValue(new Promise(() => {}));
  Object.assign(browser.runtime, { sendMessage });
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

function Card() {
  const files = useSearchList(BASE);
  return (
    <Search
      look={{ baseUrl: BASE, colors: {} }}
      files={files}
      courses={files.list?.courses ?? []}
    />
  );
}

async function show(at: number, items: { id: number; name: string; url: string }[]) {
  const courses = [{ id: 1, name: 'Algebra', items }];
  await browser.storage.local.set({ searchIndex: { baseUrl: BASE, at, courses } });
  render(<Card />, root);
}

const type = (text: string) => {
  const input = root.querySelector('input')!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
};
const status = () => root.querySelector('[role="status"]')!.textContent;

test('a capped list has no count, and a locked item says it opens the course page', async () => {
  const items = Array.from({ length: 25 }, (_, id) => ({ id, name: 'sheet', url: page(1) }));
  await show(Date.now(), [...items, { id: 99, name: 'open', url: `${BASE}/mod/page/view.php` }]);
  type('sheet');
  await vi.waitFor(() => expect(status()).toBe(he.searchCapped.message));
  expect(root.querySelector('li')!.textContent).toContain(he.searchOpensCourse.message);
  type('open');
  await vi.waitFor(() => expect(status()).toBe(`${he.searchCount.message} 1`));
  expect(root.querySelector('li')!.textContent).not.toContain(he.searchOpensCourse.message);
});

test('courses that were not checked are named before anything is typed', async () => {
  const courses = [{ id: 1, name: 'Algebra', items: [], failed: true }];
  await browser.storage.local.set({ searchIndex: { baseUrl: BASE, at: Date.now(), courses } });
  render(<Card />, root);
  await vi.waitFor(() =>
    expect(root.querySelector('.notice')!.textContent).toContain(he.searchNotChecked.message),
  );
  expect(root.querySelector('.notice a')!.getAttribute('href')).toBe(page(1));
  // The list's date and its update button are there too.
  expect(root.querySelector('.search-foot button')).not.toBeNull();
});

test('while an old list updates, no hits yet is not "no results"', async () => {
  await show(0, []);
  type('missing');
  await vi.waitFor(() => expect(status()).toBe(he.searchNone.message));
  root.querySelector('input')!.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(status()).toBe(he.searchLoading.message));
});

test.each([
  ['a fresh list', Date.now(), false],
  ['a list over a day old', Date.now() - 90_000_000, true],
])('the date and the update button: %s', async (_, at, shown) => {
  await show(at, [{ id: 1, name: 'sheet', url: page(1) }]);
  type('sheet');
  await vi.waitFor(() => expect(status()).toBe(`${he.searchCount.message} 1`));
  expect(root.querySelector('.search-foot button') !== null).toBe(shown);
  expect(root.textContent!.includes(he.searchListFrom.message)).toBe(shown);
});
