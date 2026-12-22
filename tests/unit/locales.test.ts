import { expect, test } from 'vitest';
import en from '../../public/_locales/en/messages.json';
import he from '../../public/_locales/he/messages.json';

test('Hebrew and English define the same messages', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(he).sort());
});
