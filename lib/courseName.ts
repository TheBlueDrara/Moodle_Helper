/** Moodle writes "2027 א <course> <lecturer>", with nothing between the last two. */
const PREFIX = /^\d{4}\s+(?:א|ב|ג|קיץ|שנתי)['׳]?\s+/;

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

/** For display only: each course with its short name, or the full one where two would look the same. */
export function withShortNames<C extends { name: string }>(courses: C[], known: string[]) {
  const short = courses.map((c) => shortCourseName(c.name, known));
  return courses.map((c, i) => ({
    ...c,
    name: short.indexOf(short[i]!) === short.lastIndexOf(short[i]!) ? short[i]! : c.name,
    fullName: c.name,
  }));
}
