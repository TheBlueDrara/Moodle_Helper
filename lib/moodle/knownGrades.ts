import type { Activity, Tracker } from './tracker';

export interface KnownGrades {
  baseUrl: string;
  /** When the grade alert last tried to check (ms). */
  triedAt: number;
  /** When it last checked every course (ms). */
  checkedAt?: number;
  /** Course ID to activity ID to grade. A course without an entry was never read. */
  courses: Record<number, Record<number, string>>;
}

export async function readKnownGrades(baseUrl: string): Promise<KnownGrades | undefined> {
  const { knownGrades } = await browser.storage.local.get('knownGrades');
  const stored = knownGrades as KnownGrades | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

export const gradesOf = (activities: Activity[]): Record<number, string> =>
  Object.fromEntries(activities.flatMap((a) => (a.grade ? [[a.id, a.grade]] : [])));

/** What the dashboard loaded is never announced. Failed courses keep their entry. */
export async function rememberGrades(baseUrl: string, courses: Tracker['courses']) {
  const known = (await readKnownGrades(baseUrl)) ?? { baseUrl, triedAt: 0, courses: {} };
  for (const { id, activities, failed } of courses) {
    // Merged: a grade that is hidden for a while is not new when it comes back.
    if (!failed) known.courses[id] = { ...known.courses[id], ...gradesOf(activities) };
  }
  await browser.storage.local.set({ knownGrades: known });
}
