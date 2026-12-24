import { normalize } from './moodle/items';

/** Moodle writes "2027 א <course> <lecturer>", with nothing between the last two. */
export const PREFIX = /^\d{4}\s+(?:א|ב|ג|קיץ|שנתי)['׳]?\s+/;

/** The course names saved from מידע-נט: the only source without the lecturer. */
export async function knownCourses(): Promise<string[]> {
  const { tests, exams } = (await browser.storage.local.get(['tests', 'exams'])) as {
    tests?: { tests: { course: string }[] };
    exams?: { items: { course: string }[] };
  };
  const names = [...(tests?.tests ?? []), ...(exams?.items ?? [])].map(({ course }) =>
    course.replace(/^\d+\s+/, ''),
  );
  return [...new Set(names)];
}

/**
 * Without the year and semester, and without the lecturer when `known` proves where the name ends.
 * Exactly two words may be left over: more could be the rest of a longer, unknown course name.
 */
export function shortCourseName(full: string, known: string[]): string {
  const name = full.replace(PREFIX, '').trim();
  return (
    known.find(
      (k) => k && name.startsWith(`${k} `) && /^\S+ \S+$/.test(name.slice(k.length + 1)),
    ) ?? name
  );
}

const SEMESTER = /^(?:סמסטר|סימסטר) (?:א|ב|קיץ)['׳]?(?: (?:תש[א-ת]["״][א-ת]|20\d\d))?$/;
const YEAR = /^(?:תש[א-ת]["״][א-ת]|20\d\d)$/;
const LECTURER = /^מרצה:? ?\p{L}+(?: \p{L}+){0,3}$/u;

/**
 * A Zoom title that says only the course, its semester and its lecturer, so the course name alone
 * can stand for it. Anything else in it may tell meetings apart, and the whole title stays.
 */
export function onlyNamesCourse(title: string, course: string): boolean {
  const [first, ...parts] = title.split(',').map((part) => part.trim().replace(/\s+/g, ' '));
  return (
    !!course &&
    first!.replace(/^קורס /, '') === course &&
    parts.every((part) => SEMESTER.test(part) || YEAR.test(part) || LECTURER.test(part))
  );
}

/** For display only: each course with its short name, or the full one where two would look the same. */
export function withShortNames<C extends { name: string }>(courses: C[], known: string[]) {
  const short = courses.map((c) => shortCourseName(c.name, known));
  return courses.map((c, i) => ({
    ...c,
    name: short.indexOf(short[i]!) === short.lastIndexOf(short[i]!) ? short[i]! : c.name,
    fullName: c.name,
  }));
}

const startsWithWords = (text: string, start: string) => `${text} `.startsWith(`${start} `);

/**
 * The Moodle course that a מידע-נט name belongs to. `known`: `knownCourses()`, which shows where a
 * lesson's course name ends. Undefined when none or several fit: never a guess.
 */
export function findCourse<C extends { name: string }>(
  title: string,
  courses: C[],
  known: string[],
): C | undefined {
  // "תר'" marks a practice class.
  const own = normalize(title.replace(/^\d+\s+/, '').replace(/^תר['׳]\s*/, ''));
  const name =
    known
      .map(normalize)
      .filter((k) => k && startsWithWords(own, k))
      .sort((a, b) => b.length - a.length)[0] ?? own;
  const found = courses.filter((c) => startsWithWords(normalize(c.name.replace(PREFIX, '')), name));
  return found.length === 1 ? found[0] : undefined;
}
