import { expect, test } from 'vitest';
import { isMarathon, marathonDate } from '../../lib/moodle/marathons';

const utc = (iso: string) => Date.parse(iso);

test('knows a marathon title', () => {
  for (const title of ['מרתון 24/12/26', 'מרתונים לבחינה', 'המרתון הגדול'])
    expect(isMarathon(title)).toBe(true);
  expect(isMarathon('תרגול לבחינה')).toBe(false);
});

test('reads the date as midnight in Israel, winter and summer', () => {
  for (const title of ['24/12/2026', '24/12/26', '24.12.26', '24.12.2026', '24-12-26'])
    expect(marathonDate(`מרתון ${title}`, undefined)).toBe(utc('2026-12-23T22:00:00Z'));
  expect(marathonDate('מרתון ב-5/7/26.', undefined)).toBe(utc('2026-07-04T21:00:00Z'));
});

test('skips what is not a date', () => {
  expect(marathonDate('מרתון 10.00-12.00 ביום 24/12/26', undefined)).toBe(
    utc('2026-12-23T22:00:00Z'),
  );
  for (const title of ['מרתון', 'מרתון 31/02/26', 'מרתון 10-12', 'מרתון 1.2.3.4'])
    expect(marathonDate(title, utc('2026-01-01T00:00:00Z'))).toBeUndefined();
});

test('picks the year by the posting time', () => {
  const posted = utc('2026-12-20T10:00:00Z');
  expect(marathonDate('מרתון 5/1', posted)).toBe(utc('2027-01-04T22:00:00Z'));
  expect(marathonDate('מרתון 1.12', posted)).toBe(utc('2026-11-30T22:00:00Z'));
  expect(marathonDate('מרתון 1/11', posted)).toBe(utc('2027-10-31T22:00:00Z'));
  expect(marathonDate('מרתון 28/12', utc('2027-01-02T10:00:00Z'))).toBe(
    utc('2026-12-27T22:00:00Z'),
  );
  expect(marathonDate('מרתון 5/1', undefined)).toBeUndefined();
});

test('"today" and "tomorrow" count from the posting day in Israel, when there is no date', () => {
  // 00:30 on 24.12 in Israel, still the 23rd in UTC.
  const posted = utc('2026-12-23T22:30:00Z');
  expect(marathonDate('מרתון היום!', posted)).toBe(utc('2026-12-23T22:00:00Z'));
  expect(marathonDate('מחר: מרתון', posted)).toBe(utc('2026-12-24T22:00:00Z'));
  // A date wins over the word.
  expect(marathonDate('מרתון היום 5/1', posted)).toBe(utc('2027-01-04T22:00:00Z'));
  for (const title of ['מרתון מהיום', 'מרתון למחרת', 'מרתון היומי'])
    expect(marathonDate(title, posted)).toBeUndefined();
  expect(marathonDate('מרתון היום', undefined)).toBeUndefined();
});
