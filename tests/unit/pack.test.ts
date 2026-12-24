import { beforeEach, expect, test } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { changePack, readHidden, readPack, setHidden, type PackFile } from '../../lib/pack';
import { stubLocks } from '../fixtures/locks';

const BASE = 'https://moodle.example.ac.il';
const file = (id: number): PackFile => ({
  id,
  course: { id: 1, name: 'אלגברה' },
  name: `קובץ ${id}`,
  url: `${BASE}/mod/resource/view.php?id=${id}`,
  added: id,
});
const add = (id: number) => changePack(BASE, id, (old) => old ?? file(id));
const note = (id: number, text: string) => changePack(BASE, id, (old) => ({ ...old!, note: text }));
const notes = async () => (await readPack(BASE)).map((f) => [f.id, f.note]);

beforeEach(() => {
  fakeBrowser.reset();
  stubLocks();
});

test('add, a note saved, cut at 300 and emptied, and remove', async () => {
  await add(1);
  await add(2);
  await note(1, 'לקרוא\nשוב');
  // Adding what is there changes nothing.
  await add(1);
  expect(await notes()).toEqual([
    [1, 'לקרוא\nשוב'],
    [2, undefined],
  ]);
  await note(1, 'א'.repeat(301));
  expect((await readPack(BASE))[0]!.note).toHaveLength(300);
  await note(1, ' \n ');
  expect((await readPack(BASE))[0]!.note).toBeUndefined();
  await changePack(BASE, 1, () => undefined);
  expect((await readPack(BASE)).map((f) => f.id)).toEqual([2]);
});

test('two changes at the same time both survive', async () => {
  await Promise.all([add(1), add(2)]);
  expect((await readPack(BASE)).map((f) => f.id)).toEqual([1, 2]);
});

test('another Moodle address has its own pack, and keeps the first one', async () => {
  const other = 'https://other.example.ac.il';
  await add(1);
  expect(await readPack(other)).toEqual([]);
  await changePack(other, 2, () => file(2));
  expect((await readPack(BASE)).map((f) => f.id)).toEqual([1]);
});

test('hidden files: per address, two quick changes both kept, only a click removes', async () => {
  await Promise.all([setHidden(BASE, 1, true), setHidden(BASE, 2, true)]);
  await setHidden('https://other.example.ac.il', 3, true);
  expect(await readHidden(BASE)).toEqual([1, 2]);
  await setHidden(BASE, 1, false);
  expect(await readHidden(BASE)).toEqual([2]);
  expect(await readHidden('https://other.example.ac.il')).toEqual([3]);
});
