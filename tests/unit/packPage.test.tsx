import { render } from 'preact';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { App } from '../../entrypoints/dashboard/App';
import { changePack, readHidden, readPack, setHidden, type PackFile } from '../../lib/pack';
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
const inFold = (id: number) => star('.sect', id);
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
  click(() => star('.recent > ul', 1));
  await focused(() => inPack(1));
  expect(packed()).toEqual(['קובץ 2', 'קובץ 3', 'קובץ 1']);
  // Shown once above the fold, still marked new and counted.
  expect(root.querySelectorAll('.recent > ul > li')).toHaveLength(0);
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

const hideButton = (id: number, within = '.sect') =>
  $<HTMLButtonElement>(`${within} .hide[aria-label$=": קובץ ${id}"]`);
const tickBox = () => root.querySelector<HTMLInputElement>('.show-hidden input');
const status = () => $('#panel-files [role=status]').textContent;
const fold = () => $('#panel-files summary').textContent;
const press = (id: number, within?: string) => {
  const b = hideButton(id, within);
  b.focus();
  b.click();
  return b;
};

test('hide leaves a placeholder with the focus, and undo brings the row back', async () => {
  await show();
  expect(tickBox()).toBeNull();
  const b = press(2);
  await vi.waitFor(() => expect(b.textContent).toBe(he.unhide.message));
  expect(document.activeElement).toBe(b);
  expect(b.closest('li')!.textContent).toContain(`${he.fileHidden.message} קובץ 2`);
  expect(b.closest('li')!.querySelector('a, button.star')).toBeNull();
  expect(status()).toBe(`${he.fileHidden.message} קובץ 2`);
  expect(fold()).toContain(`2 ${he.filesCount.message}`);
  expect($('.sect h3').textContent).toContain('(2)');
  expect(tickBox()!.parentElement!.textContent).toContain('(1)');
  expect(await readHidden(BASE)).toEqual([2]);
  b.click();
  await vi.waitFor(() => expect(b.textContent).toBe(he.hide.message));
  expect(b.isConnected).toBe(true);
  expect(document.activeElement).toBe(b);
  expect(status()).toBe(`${he.fileShown.message} קובץ 2`);
  expect(tickBox()).toBeNull();
});

test('the tick box shows hidden files, and leaving the tab clears placeholders', async () => {
  await show();
  press(2);
  await vi.waitFor(() => expect(tickBox()).not.toBeNull());
  location.hash = 'tasks';
  await vi.waitFor(() => expect(hideButton(2)).toBeNull());
  location.hash = 'files';
  await settle();
  expect(hideButton(2)).toBeNull();
  tickBox()!.click();
  await vi.waitFor(() => expect(hideButton(2)).not.toBeNull());
  expect(hideButton(2).textContent).toBe(he.unhide.message);
  expect(hideButton(2).closest('li')!.querySelector('.dim a')).not.toBeNull();
  expect(inFold(2)).not.toBeNull();
  expect(fold()).toContain(`3 ${he.filesCount.message}`);
  // Hiding while ticked: no placeholder, the row turns muted.
  press(1);
  await vi.waitFor(() => expect(hideButton(1).textContent).toBe(he.unhide.message));
  expect(hideButton(1).closest('li')!.querySelector('a')).not.toBeNull();
  // The last one brought back: the box goes, the focus stays on the row.
  press(1);
  await vi.waitFor(() => expect(hideButton(1).textContent).toBe(he.hide.message));
  const last = press(2);
  await vi.waitFor(() => expect(tickBox()).toBeNull());
  expect(document.activeElement).toBe(last);
});

test('everything hidden keeps the course and says so; starring unhides', async () => {
  await setHidden(BASE, 1, true);
  await setHidden(BASE, 2, true);
  await setHidden(BASE, 3, true);
  render(<span />, root);
  await browser.storage.local.set({
    baseUrl: BASE,
    tracker: {
      baseUrl: BASE,
      fetchedAt: 1,
      courses: [{ id: 1, name: 'אלגברה', activities: [], posts: [] }],
    },
    searchIndex: {
      baseUrl: BASE,
      at: Date.now(),
      courses: [
        {
          id: 1,
          name: 'אלגברה',
          items: [1, 2, 3].map((id) => ({ id, name: `קובץ ${id}`, url: url(id) })),
        },
      ],
    },
  });
  render(<App />, root);
  await vi.waitFor(() =>
    expect($('#panel-files .course-card').textContent).toContain(he.filesAllHidden.message),
  );
  expect(root.querySelector('#panel-files details')).toBeNull();
  tickBox()!.click();
  await vi.waitFor(() => expect(inFold(2)).not.toBeNull());
  click(() => inFold(2));
  await vi.waitFor(async () => expect(await readHidden(BASE)).toEqual([1, 3]));
});

test('a new row keeps its place as a placeholder, and no sixth is pulled up', async () => {
  await show([], [1, 2, 3, 4, 5, 6]);
  const rows = () => root.querySelectorAll('.recent > ul > li');
  expect(rows()).toHaveLength(5);
  const b = press(2, '.recent > ul');
  await vi.waitFor(() => expect(b.textContent).toBe(he.unhide.message));
  expect(rows()).toHaveLength(5);
  expect(rows()[1]!.textContent).toContain(he.fileHidden.message);
  location.hash = 'tasks';
  await settle();
  location.hash = 'files';
  await vi.waitFor(() => expect(rows()[1]!.textContent).not.toContain(he.fileHidden.message));
  expect(rows()).toHaveLength(5);
});

test('a failed hide keeps the row and the focus', async () => {
  await show();
  const set = vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
  const b = press(2);
  await vi.waitFor(() => expect($('.pack-failed').textContent).toBe(he.saveFailed.message));
  expect(b.textContent).toBe(he.hide.message);
  expect(document.activeElement).toBe(b);
  set.mockRestore();
});

test('leaving warns only while a changed note is not saved', async () => {
  const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  // The page starts or stops warning a moment after the text is drawn.
  const warning = (on: boolean) => vi.waitFor(() => expect(warns()).toBe(on));
  await show([saved(1, { note: 'ישן' })]);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await settle();
  await warning(false);
  await type('חדש');
  await warning(true);
  await type('ישן');
  await warning(false);
  await type('חדש');
  click(() => button(he.cancel.message));
  await settle();
  await warning(false);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('חדש');
  click(() => button(he.noteSave.message));
  await warning(false);
  click(() => noteButton(1));
  await focused(() => $('textarea'));
  await type('עוד');
  await warning(true);
  render(null, root);
  await settle();
  await warning(false);
});

/** Courses 1.. with files `id*10+1..`; those in `fresh` are new in Moodle. */
async function many(counts: number[], fresh: number[] = [], pack: PackFile[] = []) {
  const courses = counts.map((n, i) => ({
    id: i + 1,
    name: `קורס ${i + 1}`,
    items: Array.from({ length: n }, (_, j) => {
      const id = (i + 1) * 10 + j + 1;
      return { id, name: `קובץ ${id}`, url: url(id), module: 'resource' };
    }),
  }));
  await browser.storage.local.set({
    baseUrl: BASE,
    tracker: {
      baseUrl: BASE,
      fetchedAt: 1,
      courses: courses.map(({ id, name }) => ({
        id,
        name,
        activities: [],
        posts: [],
        changes: {
          at: 1,
          posts: [],
          files: fresh
            .filter((f) => Math.floor(f / 10) === id)
            .map((f) => ({ id: f, title: `קובץ ${f}`, url: url(f) })),
        },
      })),
    },
    searchIndex: { baseUrl: BASE, at: Date.now(), courses },
    packs: { [BASE]: pack },
  });
  render(<App />, root);
  await vi.waitFor(() =>
    expect(root.querySelectorAll('#panel-files :is(.group, .course-card)')).toHaveLength(
      counts.length,
    ),
  );
}

/** The cards of the files tab, in order. */
const layout = () =>
  [...root.querySelectorAll('.files-list .course-card h2')].map((h) => h.textContent);
const leaveAndReturn = async () => {
  location.hash = 'tasks';
  await settle();
  location.hash = 'files';
  await settle();
};

test('cards: new files first, then a pack, then the rest', async () => {
  await many([1, 2, 1], [21], [saved(31, { course: { id: 3, name: 'קורס 3' } })]);
  expect(layout()).toEqual(['קורס 2', 'קורס 3', 'קורס 1']);
  // The closed card answers: what is new, and what is in the pack.
  const [fresh, pack] = root.querySelectorAll('.course-card summary');
  expect(fresh!.textContent).toContain(`${he.newMark.message}: קובץ 21`);
  expect(pack!.textContent).toContain(`1 ${he.packStar.message}`);
  expect($('[data-course="1"] summary .muted').textContent).toBe(he.filesCountOne.message);
  expect($('.course-card summary :is(a, button)')).toBeNull();
  expect($('[data-course="1"] .inside a').getAttribute('href')).toBe(
    `${BASE}/course/view.php?id=1`,
  );
});

test('the order stays while the tab is open, also after a star', async () => {
  await many([2, 2]);
  expect(layout()).toEqual(['קורס 1', 'קורס 2']);
  expect($('.course-card summary .muted').textContent).toBe(`2 ${he.filesCount.message}`);
  click(() => inFold(21));
  await vi.waitFor(() => expect(packed()).toEqual(['קובץ 21']));
  expect(layout()).toEqual(['קורס 1', 'קורס 2']);
  expect(root.querySelectorAll('.course-card')[1]!.querySelector('.pack')).not.toBeNull();
  // The last pack file: the focus goes to the card's summary.
  click(() => inPack(21));
  await focused(() => $('[data-at="fold-2"]'));
  expect($('[data-at="fold-2"]').tagName).toBe('SUMMARY');
  await vi.waitFor(() => expect(packed()).toEqual([]));
  click(() => inFold(21));
  await vi.waitFor(() => expect(packed()).toHaveLength(1));
  await leaveAndReturn();
  expect(layout()).toEqual(['קורס 2', 'קורס 1']);
});

test('a card keeps its place after its last recent file is hidden', async () => {
  await many([1, 2], [21]);
  press(21, '.recent');
  await vi.waitFor(async () => expect(await readHidden(BASE)).toEqual([21]));
  await settle();
  expect(layout()).toEqual(['קורס 2', 'קורס 1']);
});

test('a card with every file hidden does not open', async () => {
  await setHidden(BASE, 11, true);
  await many([1, 3]);
  expect(layout()).toEqual(['קורס 1', 'קורס 2']);
  const card = $('.course-card');
  expect(card.tagName).toBe('DIV');
  expect(card.textContent).toContain(he.filesAllHidden.message);
  expect(card.querySelector('summary, a, button')).toBeNull();
});
