/** Reading the lessons table, the exams page, the timetable list and the grades list of מידע-נט. */
import { israelTime, israelDay } from '../israelTime';
import { cellText, EXAMS_HEADING, GRADES_HEADING, SEMESTERS_HEADING } from './yedion';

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
    if (!date) {
      // Never a lesson that is silently missing. A shorter row is only the site's own button.
      if (cells !== header && text && cells.length >= header.length) return 'unreadable';
      continue;
    }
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
    const rows = table.querySelectorAll(':scope > .Father.Tr');
    if (!rows.length && table.querySelector('.Father.Tr')) return 'unreadable';
    for (const row of rows) {
      const text = (column: ExamColumn) => cellText(row.children[index(column)]);
      const date = text('date').match(DATE);
      if (!date) {
        // No date yet is skipped; one written in another way is never silently missing.
        if (text('date')) return 'unreadable';
        continue;
      }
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

/** A lesson of the week, from the timetable list of a whole year. It has no dates. */
export interface SemesterLesson {
  /** 'א' or 'ב'; anything else is kept and not shown. */
  semester: string;
  course: string;
  tutorial: boolean;
  online: boolean;
  /** 0 is Sunday. */
  day?: number;
  /** 'HH:MM' */
  from?: string;
  to?: string;
  room: string;
  site: string;
  /** The college marks it as overlapping another lesson. */
  overlap: boolean;
}

// The starts of the header texts. The lecturer and the codes are left out on purpose.
const SEMESTER_COLUMNS = {
  semester: 'סמסטר',
  course: 'שם הקורס',
  kind: 'סוג מקצוע',
  when: 'יום ושעות',
  room: 'חדר',
  site: 'אתר',
};
type SemesterColumn = keyof typeof SEMESTER_COLUMNS;

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שי?שי', 'שבת'];
/** "-", "יום שני -" or "יום ראשון 19:15 - 16:00". */
const WHEN = new RegExp(
  `^(?:-|יום (${DAYS.join('|')}) (?:-|(\\d{1,2}:\\d{2}) - (\\d{1,2}:\\d{2})))$`,
);
const OVERLAP = /\s*\*{3}\s*יש חפיפה בשעות\s*\*{3}/;
const TUTORIAL = /^תר['׳]\s*/;

/** Undefined when this is not the timetable list, or has no table yet. */
export function readSemesters(document: Document): SemesterLesson[] | 'unreadable' | undefined {
  const headings = [...document.querySelectorAll('h1, h2, h3')];
  if (!headings.some((h) => cellText(h).includes(SEMESTERS_HEADING))) return undefined;

  const tables = [...document.querySelectorAll('.Table')];
  for (const table of tables) {
    // The header row is in the table, or right before it.
    const header = table.querySelector('.Th') ?? table.previousElementSibling;
    const headers = [...(header?.children ?? [])].map(cellText);
    const index = (column: SemesterColumn) =>
      headers.findIndex((h) => h.startsWith(SEMESTER_COLUMNS[column]));
    if ((Object.keys(SEMESTER_COLUMNS) as SemesterColumn[]).some((c) => index(c) < 0)) continue;

    const lessons: SemesterLesson[] = [];
    for (const row of table.querySelectorAll(':scope > .Father.Tr')) {
      const text = (column: SemesterColumn) => cellText(row.children[index(column)]);
      const when = text('when').match(WHEN);
      // Never a lesson that is silently missing.
      if (!when) return 'unreadable';
      const [, day, first, second] = when;
      // The end comes first in the site's text.
      const hours = [first, second].flatMap((h) => (h ? [h.padStart(5, '0')] : [])).sort();
      const name = text('course');
      const course = name.replace(OVERLAP, '').trim();
      const known = (value: string) => (value === '-' ? '' : value);
      lessons.push({
        semester: text('semester').replace(/['׳]$/, ''),
        course: course.replace(TUTORIAL, ''),
        tutorial: TUTORIAL.test(course),
        online: text('kind').includes('מקוון'),
        ...(day && { day: DAYS.findIndex((d) => new RegExp(`^${d}$`).test(day)) }),
        ...(hours.length && { from: hours[0], to: hours[1] }),
        room: known(text('room')),
        site: known(text('site')),
        overlap: OVERLAP.test(name),
      });
    }
    return lessons.length ? lessons : 'unreadable';
  }
  return tables.length ? 'unreadable' : undefined;
}

/** A course's row in the grades list. The code, the lecturer and the credits are left out. */
export interface CourseGrade {
  /** "שנה תשפ"ז סמסטר א" */
  semester: string;
  course: string;
  kind: string;
  /** The number of the מועד. */
  sitting: string;
  /** As the college wrote it: "טרם", a number or another word. */
  grade: string;
  /** A date, or empty. */
  appealBy: string;
}

const GRADE = /^ציון:/;
const APPEAL_BY = /^תאריך אחרון לערעור:/;

/** Undefined when this is not the grades list, or has no cards yet. */
export function readCourseGrades(document: Document): CourseGrade[] | 'unreadable' | undefined {
  const headings = [...document.querySelectorAll('h1, h2, h3')];
  if (!headings.some((h) => cellText(h).includes(GRADES_HEADING))) return undefined;
  const cards = [...document.querySelectorAll('.Box_ph.card')];
  if (!cards.length) return undefined;

  const grades: CourseGrade[] = [];
  for (const card of cards) {
    const copy = card.cloneNode(true) as Element;
    copy.querySelectorAll('button').forEach((button) => button.remove());
    const course = cellText(copy.querySelector('h2.pagetitle') ?? undefined).replace(
      /^\d+(\s+|$)/,
      '',
    );
    const grade = [...copy.querySelectorAll('strong')].map(cellText).find((s) => GRADE.test(s));
    // Never a course that is silently missing.
    if (!course || grade === undefined) return 'unreadable';
    const [info, kind] = [...copy.querySelectorAll(':scope > div.InRange')].map(cellText);
    const appeal = [...copy.querySelectorAll(':scope > div')]
      .map(cellText)
      .find((s) => APPEAL_BY.test(s));
    grades.push({
      semester: cellText(card.closest('details')?.querySelector('summary h3') ?? undefined),
      course,
      kind: kind ?? '',
      sitting: /מועד\s*([^\s/]+)/.exec(info ?? '')?.[1] ?? '',
      grade: grade.replace(GRADE, '').trim(),
      appealBy: appeal?.replace(APPEAL_BY, '').trim() ?? '',
    });
  }
  return grades;
}
