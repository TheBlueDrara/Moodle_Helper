import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { readScore, readScores, saveScore } from '../../lib/yedion/score';
import { disconnectYedion } from '../../lib/yedion/yedionAccess';
import { sheet, zip, type Cell } from '../fixtures/xlsx';

const TITLE = 'Student Answers for the Test \r\n110142_01122026 - Master Output';
const HEADER = ['שאלון', 'Qst 1', 'Qst 2', 'Qst 3', 'Correct'];
const COURSE = '110142 קורס לדוגמה';
const answers = (form: number, correct: Cell) => [form, '1 (1) [2]', '2 (5) [3]', '3', correct];

const usual = (...rows: Cell[][]) => [[TITLE], ['guidance'], ['guidance'], HEADER, ...rows];
const file = (rows: Cell[][], options?: Parameters<typeof sheet>[1]) =>
  new Blob([sheet(rows, options)]);
const read = (blob: Blob, form = '072', course = COURSE) => readScore(blob, form, course);
const found = (correct: number) => ({ ok: true, score: { correct, total: 3 } });
const error = (code: string) => ({ ok: false, error: code });

beforeEach(() => fakeBrowser.reset());

test.each([
  ['deflated, shared strings', {}],
  ['stored', { method: 0 }],
  ['inline strings', { inline: true }],
])('finds form 072 as 72: %s', async (_, options) => {
  expect(await read(file(usual(answers(7, 1), answers(72, 2)), options))).toEqual(found(2));
});

test('missing middle cells do not shift the columns', async () => {
  const row = [72, undefined, undefined, '3', 1];
  expect(await read(file(usual(row)))).toEqual(found(1));
});

test('rich text is joined and phonetic text skipped', async () => {
  const xml = `<worksheet><sheetData>
    <row><c r="A1" t="s"><v>0</v></c></row>
    <row><c r="A2" t="s"><v>1</v></c><c r="B2" t="inlineStr"><is><t>Qst 1</t></is></c><c r="C2" t="s"><v>2</v></c></row>
    <row><c r="A3"><v>72</v></c><c r="C3"><v>1</v></c></row>
  </sheetData></worksheet>`;
  const strings = `<sst><si><r><t>1101</t></r><r><t>42_x</t></r></si>
    <si><t>שאלון</t><rPh><t>zzz</t></rPh></si><si><r><t>Corr</t></r><r><t>ect</t></r></si></sst>`;
  const blob = new Blob([
    zip({ 'xl/worksheets/sheet1.xml': xml, 'xl/sharedStrings.xml': strings }),
  ]);
  expect(await read(blob)).toEqual({ ok: true, score: { correct: 1, total: 1 } });
});

test('form numbers: not found, and repeated', async () => {
  expect(await read(file(usual(answers(7, 1))))).toEqual(error('notFound'));
  expect(await read(file(usual(answers(72, 2), answers(72, 2))))).toEqual(found(2));
  expect(await read(file(usual(answers(72, 2), answers(72, 3))))).toEqual(error('duplicate'));
});

test('the course code must be a whole number in the title', async () => {
  const blob = file(usual(answers(72, 2)));
  for (const course of ['999999 x', '10142 x', '11014 x']) {
    expect(await read(blob, '072', course)).toEqual(error('wrongCourse'));
  }
  expect(await read(blob, '072', 'no code')).toEqual(found(2));
});

test.each([
  ['above the total', 4],
  ['negative', -1],
  ['not whole', 1.5],
  ['not a number', 'x'],
  ['missing', undefined],
])('Correct %s is unreadable', async (_, correct) => {
  expect(await read(file(usual(answers(72, correct))))).toEqual(error('unreadable'));
});

test('malformed files are unreadable, not errors', async () => {
  const good = sheet(usual(answers(72, 2)));
  for (const blob of [
    new Blob(['not a zip, only some text that is long enough']),
    new Blob([]),
    new Blob([good.slice(0, -30)]),
    new Blob([good.slice(40)]),
    new Blob([zip({ 'other.xml': '<a/>' })]),
    new Blob([zip({ 'xl/worksheets/sheet1.xml': '<worksheet><row' })]),
    file([[TITLE], ['no header']]),
    file([[TITLE], ['שאלון', 'Correct'], [72, 0]]),
    new Blob([good, new Uint8Array(5 * 1024 * 1024)]),
    new Blob([zip({ 'xl/worksheets/sheet1.xml': ' '.repeat(21 * 1024 * 1024) })]),
  ]) {
    expect(await read(blob)).toEqual(error('unreadable'));
  }
});

test('scores are saved, removed, and deleted on disconnect', async () => {
  const score = { correct: 2, total: 3 };
  await saveScore('a', score);
  await saveScore('b', score);
  await saveScore('a', undefined);
  expect(await readScores()).toEqual({ b: score });

  Object.assign(browser, {
    scripting: { unregisterContentScripts: vi.fn().mockResolvedValue(undefined) },
  });
  Object.assign(browser.permissions, { remove: vi.fn().mockResolvedValue(true) });
  const data = { items: [], readAt: 1 };
  await browser.storage.local.set({ lessons: data, exams: data, tests: data });
  await disconnectYedion();
  expect(await browser.storage.local.get()).toEqual({});
});
