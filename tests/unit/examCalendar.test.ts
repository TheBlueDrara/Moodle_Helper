import { afterEach, expect, test, vi } from 'vitest';
import { examCalendar, lateSitting, type CalendarDay, type WeeksOff } from '../../lib/examCalendar';
import { israelDay, israelTime } from '../../lib/israelTime';

afterEach(() => vi.unstubAllEnvs());

const at = (month: number, day: number, hour?: number, year = 2027) =>
  israelTime(year, month, day, hour ?? 0)!;
const exam = (month: number, day: number, hour?: number, year = 2027) => ({
  exam: {
    start: at(month, day, hour, year),
    timed: hour !== undefined,
    course: '',
    type: '',
    sitting: '',
    room: '',
  },
});
// A Tuesday.
const NOW = at(1, 12, 10);

const days = <T>(cells: (CalendarDay<T> | WeeksOff)[]) =>
  cells.filter((c): c is CalendarDay<T> => 'exams' in c);
/** "d.m" of a cell, by its own moment. */
const date = (cell: { at: number }) =>
  `${new Date(cell.at).getUTCDate()}.${new Date(cell.at).getUTCMonth() + 1}`;
const folded = <T>(cells: (CalendarDay<T> | WeeksOff)[]) =>
  cells.flatMap((c) => ('weeks' in c ? [c.weeks] : []));

test('from the Sunday of today to the Saturday of the last exam, also for an exam today', () => {
  const cells = days(examCalendar([exam(1, 12, 8)], NOW, false));
  expect(cells.map(date)).toEqual(['10.1', '11.1', '12.1', '13.1', '14.1', '15.1', '16.1']);
  expect(cells.map((c) => c.today)).toEqual([false, false, true, false, false, false, false]);
  expect(cells[2]!.exams).toHaveLength(1);
  expect(cells.map((c) => c.month)).toEqual([true, false, false, false, false, false, false]);
  expect(examCalendar([], NOW, false)).toEqual([]);
});

test('today’s week is there without an exam in it', () => {
  const cells = days(examCalendar([exam(1, 20, 9)], NOW, false));
  expect(cells).toHaveLength(14);
  expect(date(cells[0]!)).toBe('10.1');
});

test('two on one day: earliest first, without an hour last', () => {
  const [late, none, early] = [exam(1, 13, 16), exam(1, 13), exam(1, 13, 9)];
  const cell = days(examCalendar([late, none, early], NOW, false))[3]!;
  expect(cell.exams).toEqual([early, late, none]);
});

test.each([
  [2, [] as number[], 28],
  [3, [3], 14],
  [4, [4], 14],
])('%i weeks without exams', (gap, off, cellCount) => {
  // The first exam is this week; the next one comes after `gap` empty weeks.
  const day = new Date(Date.UTC(2027, 0, 12 + 7 * (gap + 1)));
  const next = exam(day.getUTCMonth() + 1, day.getUTCDate(), 9);
  const cells = examCalendar([exam(1, 12, 9), next], NOW, false);
  expect(folded(cells)).toEqual(off);
  expect(days(cells)).toHaveLength(cellCount);
});

test('today’s week is never folded into the run after it', () => {
  const cells = examCalendar([exam(2, 16, 9)], NOW, false);
  expect(folded(cells)).toEqual([4]);
  expect(date(days(cells)[0]!)).toBe('10.1');
  // The 1st of February is inside the fold, so the week after it names the month.
  expect(
    days(cells)
      .filter((c) => c.month)
      .map(date),
  ).toEqual(['10.1', '14.2']);
});

test('full free days before an exam day, also over folded weeks', () => {
  const cells = days(
    examCalendar([exam(1, 12, 9), exam(1, 13, 9), exam(1, 15, 9), exam(2, 16, 9)], NOW, false),
  );
  const free = cells.filter((c) => c.exams.length).map((c) => c.free);
  expect(free).toEqual([0, 0, 1, 31]);
});

test('every 1st names the month, over a year change too', () => {
  const now = at(12, 28, 10, 2026);
  const cells = days(examCalendar([exam(1, 5, 9)], now, false));
  expect(cells.filter((c) => c.month).map(date)).toEqual(['27.12', '1.1']);
  expect(cells).toHaveLength(14);
});

test('while filtering, from the first shown exam’s week to the last one’s', () => {
  const cells = days(examCalendar([exam(2, 3, 9)], NOW, true));
  expect(cells).toHaveLength(7);
  expect(date(cells[0]!)).toBe('31.1');
});

test.each(['Pacific/Auckland', 'America/Los_Angeles'])(
  'Israeli days through both clock changes, on a computer in %s',
  (zone) => {
    vi.stubEnv('TZ', zone);
    for (const [now, last] of [
      [at(3, 22, 0), exam(3, 28, 0)],
      [at(10, 25, 23), exam(11, 1)],
    ] as const) {
      const cells = days(examCalendar([last], now, false));
      expect(cells).toHaveLength(14);
      cells.forEach((cell, i) => {
        expect(cell.day).toBe(cells[0]!.day + i);
        expect(israelDay(cell.at)).toBe(cell.day);
      });
      expect(cells.filter((c) => c.today).map((c) => c.day)).toEqual([israelDay(now)]);
      expect(cells.find((c) => c.exams.length)!.day).toBe(israelDay(last.exam.start));
    }
  },
);

test.each([
  ['א', false],
  ['א`', false],
  ['A', false],
  ["'A'", false],
  ['1', false],
  ['', false],
  ['ב', true],
  ['ב`', true],
  ['2', true],
])('sitting %s is late: %s', (sitting, late) => {
  expect(lateSitting(sitting)).toBe(late);
});
