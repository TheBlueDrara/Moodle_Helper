import { beforeEach, expect, test } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';
import {
  canRetry,
  estimate,
  onlyParts,
  savedParts,
  pickLink,
  queueNames,
  summary,
  type End,
} from '../../lib/moodle/videoQueue';
import he from '../../public/_locales/he/messages.json';

beforeEach(() => {
  fakeBrowser.reset();
  browser.i18n.getMessage = ((key: string) =>
    (he as Record<string, { message: string }>)[key]?.message ??
    '') as typeof browser.i18n.getMessage;
});

/** Without the marks that keep a number and its unit in order. */
const plain = (text: string) => text.replace(/[\u2066\u2069]/g, '');
const lengths = (n: number, minutes: number) => Array<number>(n).fill(minutes * 60);

test('the note: the size in full quality, "many" from five, "at least" without a length', () => {
  expect(estimate('full', [])).toBe('');
  expect(plain(estimate('full', lengths(1, 75)))).toBe('בערך 225 MB.');
  expect(plain(estimate('full', lengths(4, 75)))).toBe('זה ייקח זמן: בערך 900 MB.');
  expect(plain(estimate('full', lengths(5, 74)))).toBe(
    'יש הרבה קבצים, ולכן זה ייקח זמן: בערך 1.1 GB.',
  );
  expect(plain(estimate('full', [...lengths(1, 100), undefined]))).toBe(
    'זה ייקח זמן: לפחות 300 MB.',
  );
  expect(estimate('full', [undefined])).toBe('');
  expect(estimate('full', Array(5).fill(undefined))).toBe('יש הרבה קבצים, ולכן זה ייקח זמן.');
});

test('the note: the time of the smaller copy and the sound, in hours above 60 minutes', () => {
  expect(estimate('small', lengths(1, 1))).toBe('עד 5 דקות בערך.');
  expect(estimate('small', lengths(12, 1))).toBe(
    'יש הרבה קבצים, ולכן זה ייקח זמן: עד 60 דקות בערך.',
  );
  expect(estimate('small', lengths(13, 1))).toContain('עד שעתיים בערך.');
  expect(estimate('small', lengths(25, 1))).toContain('עד 3 שעות בערך.');
  expect(estimate('sound', lengths(30, 1))).toContain('עד 60 דקות בערך.');
  expect(estimate('sound', lengths(31, 1))).toContain('עד שעתיים בערך.');
});

test('two files of one name get their group, and only they', () => {
  const list = [
    { parts: ['קורס', '2027-01-05'], group: 'קבוצה 1' },
    { parts: ['קורס', '2027-01-05'], group: 'קבוצה 2' },
    { parts: ['קורס', '2027-01-06'], group: 'קבוצה 1' },
  ];
  expect(queueNames(list, 'mp4')).toEqual([
    'קורס - 2027-01-05 - קבוצה 1.mp4',
    'קורס - 2027-01-05 - קבוצה 2.mp4',
    'קורס - 2027-01-06.mp4',
  ]);
});

test('the view that was asked for, or the only one with a link', () => {
  const links = [
    { view: 'shared' as const, url: 'a' },
    { view: 'active' as const, url: 'b' },
  ];
  expect(pickLink(links, 'active')!.url).toBe('b');
  expect(pickLink([links[0]!, { view: 'active' }], 'active')!.url).toBe('a');
  expect(pickLink([{ view: 'shared' }], 'shared')).toBeUndefined();
});

test('what can be tried again', () => {
  const ends: End[] = ['page', 'noVideo', 'save', 'failed', 'noSound', 'unsupported'];
  expect(ends.filter(canRetry)).toEqual(['page', 'noVideo', 'save', 'failed']);
  expect(canRetry('done')).toBe(false);
  expect(canRetry('over')).toBe(false);
});

test('the words of the end, for one and for many', () => {
  expect(summary(['done'], 1, false)).toBe('✓ ההקלטה ירדה למחשב.');
  expect(summary(['done', 'done'], 2, false)).toBe('✓ 2 הקלטות ירדו למחשב.');
  expect(summary(['done', 'done', 'save'], 3, false)).toBe('ירדו 2 מתוך 3 הקלטות.');
  expect(summary(['done', 'save'], 12, true)).toBe('ההורדה נעצרה. ירדה הקלטה אחת מתוך 12.');
  expect(summary(['save'], 1, false)).toBe('לא ירדה אף הקלטה.');
  expect(plain(summary(['over', 'done'], 2, false))).toContain('אחת מהן גדולה מ-\u200e200 MB.');
  expect(summary(['over', 'over'], 2, false)).toContain('2 מהן גדולות');
});

test('what was saved of a long lesson, also in the words of a stopped queue', () => {
  const one = { of: 2, sizes: [1] };
  const two = { of: 3, sizes: [1, 1] };
  expect(savedParts(one)).toBe('חלק 1 מתוך 2');
  expect(savedParts(two)).toBe('חלקים 1 עד 2 מתוך 3');
  expect(onlyParts(one)).toBe('ירד רק חלק 1 מתוך 2.');
  expect(onlyParts(two)).toBe('ירדו רק חלקים 1 עד 2 מתוך 3.');
  expect(summary(['done'], 3, true, one)).toBe(
    'ההורדה נעצרה. ירדה הקלטה אחת מתוך 3. מההקלטה האחרונה ירד רק חלק 1 מתוך 2.',
  );
  expect(summary([], 1, true, two)).toContain('לא ירדה אף הקלטה במלואה.');
  expect(summary([], 1, true, two)).toContain('מההקלטה האחרונה ירדו רק חלקים 1 עד 2 מתוך 3.');
});
