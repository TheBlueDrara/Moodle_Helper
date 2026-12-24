/** Reading the lessons table and the exams page of מידע-נט. */
import { israelTime, israelDay } from '../israelTime';
import { cellText, EXAMS_HEADING } from './yedion';

export interface Lesson {
  /** ms */
  start: number;
  end: number;
  title: string;
  room: string;
}

/** How lessons and exams are saved. */
export interface Saved<T> {
  items: T[];
  /** ms */
  readAt: number;
  /** The last visit could not be read, so `items` is older. */
  unreadable?: true;
}

export interface Exam {
  /** ms; midnight in Israel when not timed */
  start: number;
  timed: boolean;
  course: string;
  type: string;
  sitting: string;
  room: string;
  /** What it was before the last change of it that was noticed. */
  was?: { start: number; timed: boolean; room: string; at: number };
}

/** Empty when the plan has no room yet. */
export const knownRoom = (room: string) => (room === 'טרם נקבע' ? '' : room);

const CHANGE_DAYS = 14;

const recent = (at: number, now: number) => israelDay(now) - israelDay(at) < CHANGE_DAYS;

const same = (a: NonNullable<Exam['was']> | Exam, b: Exam) =>
  a.start === b.start && a.timed === b.timed && knownRoom(a.room) === knownRoom(b.room);

/** The new list, each exam with what it was before. Only one that both lists have once is compared. */
export function withChanges(older: Exam[], newer: Exam[], now: number): Exam[] {
  const id = (e: Exam) => [e.course, e.type, e.sitting].join('|');
  const only = (list: Exam[], exam: Exam) => {
    const found = list.filter((e) => id(e) === id(exam));
    return found.length === 1 ? found[0] : undefined;
  };
  return newer.map((exam) => {
    const old = only(newer, exam) && only(older, exam);
    if (!old) return exam;
    const kept = old.was && recent(old.was.at, now) ? old.was : undefined;
    if (same(old, exam)) return kept ? { ...exam, was: kept } : exam;
    // Back to the old value: nothing to say.
    if (kept && same(kept, exam)) return exam;
    const { start, timed, room } = old;
    return { ...exam, was: { start, timed, room, at: now } };
  });
}

/** The labels of a change, as message names. "Set" ones are a first hour or room, not a change. */
export function examChange({ start, timed, room, was }: Exam, now: number) {
  if (!was || !recent(was.at, now)) return {};
  const date =
    israelDay(was.start) !== israelDay(start)
      ? 'examDateChanged'
      : was.timed && (!timed || was.start !== start)
        ? 'examTimeChanged'
        : timed && !was.timed
          ? 'examTimeSet'
          : undefined;
  const moved = knownRoom(was.room) !== knownRoom(room);
  const where = moved ? (knownRoom(was.room) ? 'examRoomChanged' : 'examRoomSet') : undefined;
  return { date, room: where } as const;
}

/** The one label for a line with no space for two: date, then hour, then room. */
export function examMark(exam: Exam, now: number) {
  const { date, room } = examChange(exam, now);
  return date && date !== 'examTimeSet' ? date : room === 'examRoomChanged' ? room : undefined;
}

/** Three calendar days or less: the warning colour. */
export const examSoon = (start: number, now: number) => israelDay(start) - israelDay(now) <= 3;

/** At least two exams ahead and not one has a room: said once, not on every row. */
export const noRoomsYet = (ahead: { room: string }[]) =>
  ahead.length >= 2 && ahead.every((exam) => !knownRoom(exam.room));

const LESSON_COLUMNS = ['תאריך ושעה', 'כותרת', 'כיתה'];

// The starts of the header texts; the date's is matched exactly. The examinee number is left out on purpose.
const EXAM_COLUMNS = {
  sitting: 'מועד',
  course: 'שם קורס',
  type: 'סוג מקצוע',
  date: 'תאריך',
  time: 'שעת התחלה',
  room: 'חדר בחינה',
};
type ExamColumn = keyof typeof EXAM_COLUMNS;

const DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const TIME = /^(\d{1,2}):(\d{2})/;
const HOURS = /^\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/;

function at([, day, month, year]: RegExpMatchArray, [hour, minute]: (string | undefined)[] = []) {
  return israelTime(
    Number(year),
    Number(month),
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
  );
}

/** Undefined when this page has no lessons table, or the site has not filled it in yet. */
export function readLessons(document: Document): Lesson[] | 'unreadable' | undefined {
  const table = document.querySelector('.TimeTable_tbl');
  if (!table?.childElementCount) return undefined;

  const rows = [...table.querySelectorAll(':scope > .row')].map((row) =>
    [...row.children].map(cellText),
  );
  const header = rows.find((cells) =>
    LESSON_COLUMNS.every((name) => cells.some((cell) => cell.startsWith(name))),
  );
  if (!header) return 'unreadable';
  const [when, title, room] = LESSON_COLUMNS.map((name) =>
    header.findIndex((cell) => cell.startsWith(name)),
  ) as [number, number, number];

  const lessons: Lesson[] = [];
  for (const cells of rows) {
    const text = cells[when] ?? '';
    const date = text.match(DATE);
    if (!date) continue;
    const hours = text.slice(date[0].length).match(HOURS);
    const start = hours && at(date, [hours[1], hours[2]]);
    const end = hours && at(date, [hours[3], hours[4]]);
    if (!start || !end) return 'unreadable';
    lessons.push({ start, end, title: cells[title] ?? '', room: cells[room] ?? '' });
  }
  return lessons;
}

/** Undefined when this is not the exams page, or its form before the search. */
export function readExams(document: Document): Exam[] | 'unreadable' | undefined {
  const headings = [...document.querySelectorAll('h1, h2, h3')];
  if (!headings.some((h) => cellText(h).includes(EXAMS_HEADING))) return undefined;

  const tables = [...document.querySelectorAll('.Table')];
  for (const table of tables) {
    // The header row is in the table, or right before it.
    const header = table.querySelector('.Th') ?? table.previousElementSibling;
    const headers = [...(header?.children ?? [])].map(cellText);
    const index = (column: ExamColumn) =>
      headers.findIndex((h) =>
        column === 'date' ? h === EXAM_COLUMNS[column] : h.startsWith(EXAM_COLUMNS[column]),
      );
    if ((Object.keys(EXAM_COLUMNS) as ExamColumn[]).some((column) => index(column) < 0)) continue;

    const exams: Exam[] = [];
    for (const row of table.querySelectorAll(':scope > .Father.Tr')) {
      const text = (column: ExamColumn) => cellText(row.children[index(column)]);
      const date = text('date').match(DATE);
      if (!date) continue;
      const time = text('time').match(TIME);
      const start = at(date, time?.slice(1));
      if (start === undefined) return 'unreadable';
      exams.push({
        start,
        timed: !!time,
        course: text('course'),
        type: text('type'),
        sitting: text('sitting'),
        room: text('room'),
      });
    }
    return exams;
  }
  return tables.length ? 'unreadable' : undefined;
}
