import { isolate } from './alerts';
import { knownCourses, withShortNames } from './courseName';
import { plainText } from './moodle/items';
import { gradesOf, readKnownGrades, type KnownGrades } from './moodle/knownGrades';
import { getCourses, MoodleError } from './moodle/moodleClient';
import { withMoodle } from './moodle/refresh';
import { readActivities } from './moodle/tracker';
import { t } from './page';
import { gradeAlertsEnabled } from './settings';

const EVERY = 6 * 3_600_000;
const LINES = 3;

/** One notification for the grades that are new since the last look. Never says the grade. */
export async function checkGrades() {
  if (!(await gradeAlertsEnabled())) return;
  await withMoodle(async (baseUrl) => {
    const now = Date.now();
    const known: KnownGrades = (await readKnownGrades(baseUrl)) ?? {
      baseUrl,
      triedAt: 0,
      courses: {},
    };
    if (now - known.triedAt <= EVERY) return;
    known.triedAt = now;
    await browser.storage.local.set({ knownGrades: known });

    const found: { courseId: number; id: number; grade: string; line: string }[] = [];
    let complete = true;
    // One course at a time, to go easy on the college's server.
    // Short names are for the notification only: they are never saved.
    const courses = withShortNames(
      (await getCourses(baseUrl)).map(({ id, fullname }) => ({ id, name: plainText(fullname) })),
      await knownCourses(),
    );
    for (const { id: courseId, name } of courses) {
      let activities;
      try {
        activities = (await readActivities(baseUrl, courseId)).map((a) => a.activity);
      } catch (error) {
        if (!(error instanceof MoodleError) || error.code !== 'UNEXPECTED_SHAPE') throw error;
        console.warn('Could not check a course for grades', error);
        complete = false;
        continue;
      }
      const old = known.courses[courseId];
      const grades = gradesOf(activities);
      // A first look at a course is silent. A new grade is saved only once it was announced.
      for (const { id, title, grade } of old ? activities : []) {
        if (!grade || old![id] === grade) continue;
        const line = `${isolate(title)} · ${isolate(name)}`;
        found.push({ courseId, id, grade, line });
        delete grades[id];
      }
      known.courses[courseId] = { ...old, ...grades };
    }
    if (complete) known.checkedAt = now;
    await browser.storage.local.set({ knownGrades: known });
    if (!found.length) return;

    const lines = found.slice(0, LINES).map((f) => f.line);
    if (found.length > LINES) lines.push(`${t('gradeAlertMore')} ${found.length - LINES}`);
    const [{ courseId: only }] = found as [(typeof found)[number]];
    const one = found.every((f) => f.courseId === only);
    await browser.notifications.create(`grades:${now}${one ? `:${only}` : ''}`, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title: found.length === 1 ? t('gradeAlertOne') : `${t('gradeAlertMany')} ${found.length}`,
      message: lines.join('\n'),
    });
    for (const { courseId, id, grade } of found) known.courses[courseId]![id] = grade;
    await browser.storage.local.set({ knownGrades: known });
  });
}
