import { afterEach, expect, test, vi } from 'vitest';
import {
  groupHomework,
  nextMeeting,
  plainText,
  relativeTime,
  toItem,
  type Item,
} from '../../lib/moodle/items';
import timeline from '../fixtures/timesort-60d.json';

const BASE = 'https://moodle.example.ac.il';
const NOW = Date.parse('2027-01-19T18:41:43Z'); // when the fixtures were captured, after date shifting
const items = timeline[0]!.data.events.map((e) => toItem(e, BASE));
const homework = (at: string, actionable = true) =>
  ({ ...items[0]!, kind: 'homework', at: Date.parse(at), actionable }) as Item;

afterEach(() => vi.unstubAllEnvs());

test('real timeline: closed work and meetings stay out of the open list', () => {
  const groups = groupHomework(items, NOW);
  const sizes = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length]));
  expect(sizes).toEqual({ overdue: 0, today: 0, week: 1, later: 1, closed: 2 });
  expect(nextMeeting(items, NOW)?.at).toBeGreaterThan(NOW);
});

test('overdue work that can still be submitted is separate from closed work', () => {
  const groups = groupHomework(
    [homework('2027-01-01T10:00Z'), homework('2027-01-01T10:00Z', false)],
    NOW,
  );
  expect([groups.overdue.length, groups.closed.length]).toEqual([1, 1]);
});

test('day boundaries follow the calendar in Israel, also abroad and across the clock change', () => {
  vi.stubEnv('TZ', 'America/New_York'); // Israel's clocks go forward on Friday 26 March 2027
  const now = Date.parse('2027-03-25T20:00+02:00');
  const groups = groupHomework(
    [
      homework('2027-03-25T23:59+02:00'),
      homework('2027-03-26T00:00+02:00'),
      homework('2027-04-01T23:59+03:00'),
      homework('2027-04-02T00:00+03:00'),
    ],
    now,
  );
  expect([groups.today.length, groups.week.length, groups.later.length]).toEqual([1, 2, 1]);
});

test('a running meeting counts as next until it ends', () => {
  const meeting = items.find((i) => i.kind === 'meeting')!;
  expect(nextMeeting([meeting], meeting.at + meeting.durationMs - 1)).toBe(meeting);
  expect(nextMeeting([meeting], meeting.at + meeting.durationMs)).toBeUndefined();
});

test('names become plain text, decoded once', () => {
  expect(plainText('א&#39; &quot;ב&quot; &#x5d0;')).toBe(`א' "ב" א`);
  expect(plainText('<img src=x onerror=alert(1)>שם')).toBe('שם');
  expect(plainText('&amp;lt;b&amp;gt; 1 < 2')).toBe('&lt;b&gt; 1 < 2');
});

test('links leaving the Moodle site are replaced', () => {
  const event = timeline[0]!.data.events[0]!;
  for (const url of ['javascript:alert(1)', `${BASE}.evil.com/x`, 'https://evil.com/']) {
    expect(toItem({ ...event, url }, BASE).url).toBe(`${BASE}/my/`);
  }
});

test('time left is rounded down', () => {
  const at = (ms: number) => relativeTime(NOW + ms, NOW, 'en-GB');
  expect(at(59 * 60_000)).toBe('in 59 minutes');
  expect(at(47.9 * 3_600_000)).toBe('in 47 hours');
  expect(at(6.9 * 86_400_000)).toBe('in 6 days');
  expect(at(-29.2 * 86_400_000)).toBe('29 days ago');
});

test('Hebrew times of one and two have no number in brackets', () => {
  const at = (ms: number) => relativeTime(NOW + ms, NOW, 'he-IL');
  expect([at(-60_000), at(2 * 3_600_000), at(2 * 86_400_000)]).toEqual([
    'לפני דקה',
    'בעוד שעתיים',
    'בעוד יומיים',
  ]);
});
