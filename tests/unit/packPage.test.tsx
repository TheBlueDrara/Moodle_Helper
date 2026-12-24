import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '../../entrypoints/dashboard/App';
import { changePack, readPack, type PackFile } from '../../lib/pack';
import he from '../../public/_locales/he/messages.json';
import { stubLocks } from '../fixtures/locks';

const BASE = 'https://moodle.example.ac.il';
const url = (id: number) => `${BASE}/mod/resource/view.php?id=${id}`;
const saved = (id: number, more: Partial<PackFile> = {}): PackFile => ({
  id,
  course: { id: 1, name: 'אלגברה' },
  name: `קובץ ${id}`,
  url: url(id),
  added: id,
  ...more,
});
let root: HTMLElement;

beforeEach(() => {
  fakeBrowser.reset();
  stubLocks();
  const event = { addListener() {}, removeListener() {} };
  Object.assign(browser.permissions, {
    contains: async () => true,
    onAdded: event,
    onRemoved: event,
  });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  Object.assign(browser.runtime, {
    sendMessage: async () => ({ ok: false, error: 'NOT_LOGGED_IN' }),
  });
  if (root) render(null, root);
  location.hash = 'files';
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
const star = (at: string, id: number) =>
  $<HTMLButtonElement>(`#panel-files ${at} .star[aria-label$="קובץ ${id}"]`);
const inPack = (id: number) => star('.pack', id);
const inFold = (id: number) => star('details', id);
const focused = (element: () => Element | null) =>
  vi.waitFor(() => expect(document.activeElement).toBe(element()));
const packed = () => [...root.querySelectorAll('.pack .title')].map((t) => t.textContent);
const button = (text: string, within = '.pack') =>
  [...root.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (b) => b.textContent === text,
  )!;
const noteButton = (id: number) =>
  $<HTMLButtonElement>(`.pack button[aria-label$=": קובץ ${id}"]:not(.star)`);
const type = async (text: string) => {
  const area = $<HTMLTextAreaElement>('textarea');
  area.value = text;
  area.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
};
const escape = (selector: string) =>
  $(selector).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const click = (element: () => HTMLElement) => element().click();
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Files 1 to 3 of one course, `fresh` of them new. */
async function show(pack: PackFile[] = [], fresh: number[] = []) {
  const files = fresh.map((id) => ({ id, title: `קובץ ${id}`, url: url(id) }));
  const course = {
    id: 1,
    name: 'אלגברה',
    activities: [],
    posts: [],
    changes: { at: 1, files, posts: [] },
  };
  const items = [1, 2, 3].map((id) => ({
    id,
    name: `קובץ ${id}`,
    url: url(id),
    module: 'resource',
  }));
  await browser.storage.local.set({
    baseUrl: BASE,
    tracker: { baseUrl: BASE, fetchedAt: 1, courses: [course] },
    searchIndex: {
      baseUrl: BASE,
      at: Date.now(),
      courses: [{ id: 1, name: 'אלגברה', items }],
    },
    packs: { [BASE]: pack },
  });
  render(<App />, root);
  await vi.waitFor(() => expect(inFold(3)).not.toBeNull());
  await vi.waitFor(() => expect(packed()).toHaveLength(pack.length));
}

test('a star in the fold keeps the focus, adding and removing', async () => {
  await show();
  expect($('#panel-files details').textContent).toContain(he.packHint.message);
  inFold(2).focus();
  click(() => inFold(2));
  await vi.waitFor(() => expect(inFold(2).getAttribute('aria-pressed')).toBe('true'));
  expect(packed()).toEqual(['קובץ 2']);
  expect($('#panel-files details').textContent).not.toContain(he.packHint.message);
  await focused(() => inFold(2));
  expect(await readPack(BASE)).toMatchObject([{ id: 2, course: { id: 1, name: 'אלגברה' } }]);
  click(() => inFold(2));
  await vi.waitFor(() => expect(packed()).toEqual([]));
  expect($('#panel-files [role=status]').textContent).toContain(he.packRemoved.message);
  await focused(() => inFold(2));
});

test('a star on a new row goes to the pack, and removing there moves on', async () => {
  await show([saved(2), saved(3)], [1]);
  click(() => star('.body > ul', 1));
  await focused(() => inPack(1));
  expect(packed()).toEqual(['קובץ 2', 'קובץ 3', 'קובץ 1']);
  // Shown once above the fold, still marked new and counted.
  expect(root.querySelectorAll('.body > ul > li')).toHaveLength(0);
  expect($('.pack .new')).not.toBeNull();
  expect($('.tabs a[href="#files"] .count').textContent).toContain('1');
  // The next row, else the previous one, else the fold.
  click(() => inPack(3));
  await focused(() => inPack(1));
  await vi.waitFor(() => expect(packed()).toHaveLength(2));
  click(() => inPack(1));
  await focused(() => inPack(2));
  await vi.waitFor(() => expect(packed()).toHaveLength(1));
  click(() => inPack(2));
  await focused(() => $('#panel-files summary'));
});

test('removing a saved note asks first, also from the fold', async () => {
  await show([saved(1, { note: 'חשוב' })]);
  for (const pressed of [() => inPack(1), () => inFold(1)]) {
    click(pressed);
    await focused(() => button(he.cancel.message));
    expect($('.pack').textContent).toContain(he.packAsk.message);
    click(() => button(he.cancel.message));
    await focused(pressed);
    click(pressed);
    await vi.waitFor(() => expect(button(he.cancel.message)).toBeDefined());
    escape('.pack [role=group]');
    await focused(pressed);
  }
  expect(await readPack(BASE)).toHaveLength(1);
  click(() => inFold(1));
  await vi.waitFor(() => expect(button(he.packAskYes.message)).toBeDefined());
  click(() => button(he.packAskYes.message));
  await vi.waitFor(async () => expect(await readPack(BASE)).toEqual([]));
  await focused(() => inFold(1));
});

test('typed text that is not saved asks first; unchanged text does not', async () => {
  await show([saved(1), saved(2)]);
  click(() => noteButton(2));
  await focused(() => $('textarea'));
  click(() => inPack(2));
  await vi.waitFor(() => expect(packed()).toEqual(['קובץ 1']));
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('טיוטה');
  click(() => inPack(1));
  await focused(() => button(he.cancel.message, '.pack [role=group]'));
});

test('the editor: Escape, cancel, save, and emptying the note', async () => {
  await show([saved(1)]);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  expect($<HTMLTextAreaElement>('textarea').maxLength).toBe(300);
  await type('שורה');
  escape('textarea');
  await settle();
  expect($<HTMLTextAreaElement>('textarea').value).toBe('שורה');
  await type('');
  escape('textarea');
  await focused(() => noteButton(1));
  expect($('textarea')).toBeNull();

  click(() => noteButton(1));
  await focused(() => $('textarea'));
  click(() => button(he.cancel.message));
  await focused(() => noteButton(1));

  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('לקרוא\nפעמיים');
  click(() => button(he.noteSave.message));
  await vi.waitFor(() => expect($('.pack .note').textContent).toBe('לקרוא\nפעמיים'));
  await focused(() => noteButton(1));
  expect(noteButton(1).textContent).toBe(he.noteEdit.message);
  expect($('#panel-files [role=status]').textContent).toBe(he.noteSaved.message);

  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('');
  click(() => button(he.noteSave.message));
  await vi.waitFor(() => expect(noteButton(1).textContent).toBe(he.noteAdd.message));
  expect((await readPack(BASE))[0]!.note).toBeUndefined();
});

test('a failed save keeps the editor and its text', async () => {
  await show([saved(1)]);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('חשוב');
  const set = vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
  click(() => button(he.noteSave.message));
  await vi.waitFor(() => expect($('.pack [role=alert]').textContent).toBe(he.saveFailed.message));
  expect(root.querySelectorAll('#panel-files [role=alert]')).toHaveLength(1);
  expect($<HTMLTextAreaElement>('textarea').value).toBe('חשוב');
  set.mockRestore();
});

test('an open editor keeps its text when another tab changes the pack', async () => {
  await show([saved(1)]);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('שלי');
  await changePack(BASE, 1, (old) => ({ ...old!, note: 'מהלשונית השנייה' }));
  await changePack(BASE, 2, () => saved(2));
  await vi.waitFor(() => expect(packed()).toHaveLength(2));
  expect($<HTMLTextAreaElement>('textarea').value).toBe('שלי');
});
