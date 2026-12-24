import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { Search } from '../../entrypoints/dashboard/Search';
import en from '../../public/_locales/en/messages.json';

const BASE = 'https://moodle.example.ac.il';
const page = (id: number) => `${BASE}/course/view.php?id=${id}`;
const sendMessage = vi.fn();
let root: HTMLElement;

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => en[key as keyof typeof en]?.message ?? '',
  );
  sendMessage.mockReset().mockReturnValue(new Promise(() => {}));
  Object.assign(browser.runtime, { sendMessage });
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

async function show(at: number, items: { id: number; name: string; url: string }[]) {
  const courses = [{ id: 1, name: 'Algebra', items }];
  await browser.storage.local.set({ searchIndex: { baseUrl: BASE, at, courses } });
  render(<Search baseUrl={BASE} known={[]} />, root);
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
  await vi.waitFor(() => expect(status()).toBe(en.searchCapped.message));
  expect(root.querySelector('li')!.textContent).toContain(en.searchOpensCourse.message);
  type('open');
  await vi.waitFor(() => expect(status()).toBe(`${en.searchCount.message} 1`));
  expect(root.querySelector('li')!.textContent).not.toContain(en.searchOpensCourse.message);
});

test('while an old list updates, no hits yet is not "no results"', async () => {
  await show(0, []);
  type('missing');
  await vi.waitFor(() => expect(status()).toBe(en.searchNone.message));
  root.querySelector('input')!.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(status()).toBe(en.searchLoading.message));
});
