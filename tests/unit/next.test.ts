import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Item } from '../../lib/moodle/items';
import { chooseNext } from '../../lib/next';

const at = (iso: string) => Date.parse(iso);
const DAY = 86_400_000;
// 23 December 2026, 23:30 in Israel; still the afternoon in Los Angeles.
const NOW = at('2026-12-23T21:30:00Z');

beforeEach(() => void vi.stubEnv('TZ', 'America/Los_Angeles'));
afterEach(() => void vi.unstubAllEnvs());

const saved = <T>(items: T[], readAt = NOW) => ({ items, readAt });
const lesson = (title: string, start: string, end: string) => ({
  title,
  room: '',
  start: at(start),
  end: at(end),
});
const exam = (course: string, start: string, timed = true) => ({
  course,
  start: at(start),
  timed,
  type: '',
  sitting: '',
  room: '',
});

test('lessons: the running one and its day, then the others; ended ones are left out', () => {
  const lessons = saved([
    lesson('tomorrow', '2026-12-24T06:00:00Z', '2026-12-24T08:00:00Z'),
    lesson('ended', '2026-12-23T18:00:00Z', '2026-12-23T21:30:00Z'),
    lesson('running', '2026-12-23T21:00:00Z', '2026-12-23T21:45:00Z'),
  ]);
  const chosen = chooseNext({ lessons }, NOW).lessons!;
  expect(chosen.next.map((l) => l.title)).toEqual(['running']);
  expect(chosen.more.map((l) => l.title)).toEqual(['tomorrow']);
  expect(chosen).toMatchObject({ past: false, old: false });
  // The last one of the day has ended.
  const later = chooseNext({ lessons }, at('2026-12-23T21:45:00Z')).lessons!;
  expect(later.next.map((l) => l.title)).toEqual(['tomorrow']);
});

test('exams: past ones are skipped, and an untimed one stays until its day ends in Israel', () => {
  const exams = saved([
    exam('later', '2027-02-01T07:00:00Z'),
    exam('yesterday', '2026-12-22T07:00:00Z'),
    exam('today', '2026-12-22T22:00:00Z', false),
  ]);
  const chosen = chooseNext({ exams }, NOW).exams!;
  expect(chosen.next!.course).toBe('today');
  expect(chosen.more.map((e) => e.course)).toEqual(['later']);
  // Half an hour on, it is 24 December in Israel.
  expect(chooseNext({ exams }, NOW + 30 * 60_000).exams!.next!.course).toBe('later');
});

test('old and past data', () => {
  const lessons = [lesson('x', '2027-03-01T06:00:00Z', '2027-03-01T08:00:00Z')];
  const exams = [exam('x', '2027-03-01T06:00:00Z')];
  const old = (days: number) =>
    chooseNext(
      { lessons: saved(lessons, NOW - days * DAY), exams: saved(exams, NOW - days * DAY) },
      NOW,
    );
  expect([old(7).lessons!.old, old(8).lessons!.old]).toEqual([false, true]);
  expect([old(30).exams!.old, old(31).exams!.old]).toEqual([false, true]);
  const passed = chooseNext({ exams: saved(exams, 0) }, at('2027-04-01T00:00:00Z')).exams;
  expect(passed).toMatchObject({ past: true, old: false, next: undefined });
  expect(chooseNext({ exams: saved([]) }, NOW).exams!.past).toBe(false);
});

test('tasks: the next upcoming one, and the overdue ones apart', () => {
  const item = (id: number, when: number, actionable = true) =>
    ({ id, kind: 'homework', at: when, actionable }) as Item;
  const items = [
    item(1, NOW + 2 * DAY),
    item(2, NOW + DAY),
    item(3, NOW - DAY),
    item(4, NOW - DAY, false),
  ];
  const { task, overdue } = chooseNext({ items }, NOW);
  expect([task!.id, overdue.map((i) => i.id)]).toEqual([2, [3]]);
});

test('marathons: dated until the day ends, undated for 30 days after posting', () => {
  const marathon = (id: number, date?: string, posted = 0) => ({
    id,
    title: '',
    at: NOW - posted * DAY,
    date: date ? at(date) : undefined,
  });
  const marathons = [
    marathon(1, undefined, 31),
    marathon(2, undefined, 30),
    marathon(3, '2027-01-05T00:00:00Z'),
    // Midnight of 23 December in Israel: today.
    marathon(4, '2026-12-22T22:00:00Z'),
    marathon(5, '2026-12-21T22:00:00Z'),
    marathon(6, undefined, 1),
  ];
  const courses = [{ id: 1, name: 'x', activities: [], marathons }];
  expect(chooseNext({ courses }, NOW).marathons.map((m) => m.id)).toEqual([4, 3, 6, 2]);
  expect(chooseNext({ courses }, NOW + 30 * 60_000).marathons.map((m) => m.id)).toEqual([3, 6]);
});
