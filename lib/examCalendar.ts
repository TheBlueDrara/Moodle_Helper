/** The cells of the exam calendar (docs/EXAM-CALENDAR.md): whole weeks of Israeli days. */
import { israelDay } from './israelTime';
import type { Exam } from './yedion/schedule';

export interface CalendarDay<T> {
  /** `israelDay` */
  day: number;
  /** A moment in that day, for its words. */
  at: number;
  today: boolean;
  /** The month is named too: the first cell, every 1st, and the first cell after folded weeks. */
  month: boolean;
  /** Earliest first, without an hour last. */
  exams: T[];
  /** Full days without an exam since the exam day before. */
  free: number;
}

/** A run of weeks without exams, as one line. */
export interface WeeksOff {
  day: number;
  weeks: number;
}

const FOLDED = 3;

// Noon UTC is the same day in Israel. 1970 began on a Thursday, and Sunday is 0.
const noon = (day: number) => day * 86_400_000 + 43_200_000;
const sunday = (day: number) => day - ((day + 4) % 7);

/** From today's week, or the first exam's while filtering, to the week of the last exam. */
export function examCalendar<T extends { exam: Pick<Exam, 'start' | 'timed'> }>(
  exams: T[],
  now: number,
  filtering: boolean,
): (CalendarDay<T> | WeeksOff)[] {
  const sorted = [...exams].sort(
    (a, b) => Number(!a.exam.timed) - Number(!b.exam.timed) || a.exam.start - b.exam.start,
  );
  const byDay = new Map<number, T[]>();
  for (const it of sorted) {
    const day = israelDay(it.exam.start);
    byDay.set(day, [...(byDay.get(day) ?? []), it]);
  }
  if (!byDay.size) return [];
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const today = israelDay(now);
  const start = sunday(filtering ? days[0]! : today);
  const cells: (CalendarDay<T> | WeeksOff)[] = [];
  let before: number | undefined;
  let empty: number[] = [];
  const week = (first: number, afterFold = false) => {
    for (let day = first; day < first + 7; day++) {
      const own = byDay.get(day) ?? [];
      cells.push({
        day,
        at: noon(day),
        today: day === today,
        month:
          day === start || (afterFold && day === first) || new Date(noon(day)).getUTCDate() === 1,
        exams: own,
        free: own.length && before !== undefined ? day - before - 1 : 0,
      });
      if (own.length) before = day;
    }
  };
  const last = sunday(days.at(-1)!);
  for (let first = start; first <= last; first += 7) {
    // The first week always shows: it has today.
    if (first > start && !days.some((day) => day >= first && day < first + 7)) {
      empty.push(first);
      continue;
    }
    const fold = empty.length >= FOLDED;
    if (fold) cells.push({ day: empty[0]!, weeks: empty.length });
    else empty.forEach((day) => week(day));
    empty = [];
    week(first, fold);
  }
  return cells;
}

/** מועד ב and on: any sitting other than the first. An empty one says nothing. */
export function lateSitting(sitting: string) {
  const letter = sitting.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  return letter !== '' && !['א', 'A', '1'].includes(letter);
}
