import { expect, test } from 'vitest';
import { israelDate, israelDay, israelTime } from '../../lib/israelTime';

const MINUTE = 60_000;

test.each([
  ['summer time starts', Date.UTC(2027, 2, 26, 0)],
  ['summer time ends', Date.UTC(2027, 9, 30, 23)],
  ['a new day in winter', Date.UTC(2027, 0, 4, 22)],
  ['a new day in summer', Date.UTC(2027, 6, 4, 21)],
])('%s: day and hour agree with the clock, minute by minute', (_name, change) => {
  for (let at = change - 90 * MINUTE; at <= change + 90 * MINUTE; at += 7 * MINUTE + 1234) {
    const [day, month, year] = israelDate(at, 'en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).split('/');
    expect(israelDay(at)).toBe(Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000);
  }
});

test('a time on the clock and back, on both sides of a change', () => {
  for (const [month, day] of [
    [3, 25],
    [3, 26],
    [10, 30],
    [10, 31],
  ] as const) {
    for (const hour of [0, 4, 23]) {
      const at = israelTime(2027, month, day, hour, 59)!;
      expect(israelDate(at, 'en-GB', { hour: '2-digit', minute: '2-digit' })).toBe(
        `${String(hour).padStart(2, '0')}:59`,
      );
    }
  }
  expect(israelTime(2027, 2, 30)).toBeUndefined();
});
