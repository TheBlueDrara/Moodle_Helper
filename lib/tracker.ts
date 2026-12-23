import { z } from 'zod';
import { plainText, safeUrl } from './items';
import {
  getCourses,
  getMaxGrade,
  getOverview,
  MoodleError,
  type MoodleErrorCode,
  type OverviewActivity,
} from './moodleClient';
import { withMoodle } from './refresh';

export interface Activity {
  /** Course module ID. */
  id: number;
  kind: 'assign' | 'quiz';
  title: string;
  url: string;
  /** ms */
  due?: number;
  status?: string;
  grade?: string;
  /** null: the activity's page shows no maximum. Missing: not read yet. */
  max?: string | null;
}

export interface Tracker {
  baseUrl: string;
  fetchedAt: number;
  courses: { id: number; name: string; activities: Activity[]; failed?: true }[];
}

export type TrackerResult = { ok: true; tracker: Tracker } | { ok: false; error: MoodleErrorCode };

// A due date is a date object, or a plain "-" when there is none.
const dueSchema = z.union([
  z.object({ timestamp: z.number() }),
  z.object({ content: z.enum(['-', '']) }),
]);
const textSchema = z.object({ content: z.union([z.string(), z.number()]).nullish() });

function content<T>(schema: z.ZodType<T>, json: string | null | undefined): T | undefined {
  if (json == null) return undefined;
  try {
    return schema.parse(JSON.parse(json));
  } catch {
    throw new MoodleError('UNEXPECTED_SHAPE');
  }
}

function text(json: string | null | undefined): string | undefined {
  const value = plainText(String(content(textSchema, json)?.content ?? ''));
  return value === '-' || value === '' ? undefined : value;
}

export function toActivity(
  raw: OverviewActivity,
  kind: Activity['kind'],
  baseUrl: string,
): Activity {
  const item = (key: string) => raw.items.find((i) => i.key === key)?.contentjson;
  const due = content(dueSchema, item('duedate'));
  const grades = raw.items
    // Grade columns have no fixed key: Moodle uses the translated label as the key.
    .filter((i) => i.key === i.name)
    .flatMap((i) => text(i.contentjson) ?? []);
  return {
    id: raw.cmid,
    kind,
    title: plainText(raw.name),
    url: safeUrl(raw.url ?? '', baseUrl),
    due: due && 'timestamp' in due ? due.timestamp * 1000 : undefined,
    status: text(item('submissionstatus')),
    grade: grades.join(', ') || undefined,
  };
}

const completionSchema = z.object({ details: z.array(z.object({ rulename: z.string() })) });

/** False when viewing the activity's page could mark it as done, or we can't tell. */
function safeToOpen(raw: OverviewActivity): boolean {
  const json = raw.items.find((i) => i.key === 'completion')?.contentjson;
  if (json == null) return true;
  try {
    const { details } = completionSchema.parse(JSON.parse(json));
    return details.every((d) => d.rulename !== 'completionview');
  } catch {
    return false;
  }
}

export async function readTracker(baseUrl: string): Promise<Tracker | undefined> {
  const { tracker } = await browser.storage.local.get('tracker');
  const stored = tracker as Tracker | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

/** Fills in `max`, from the saved dashboard if the grade is unchanged, else from the page. */
async function addMax(
  baseUrl: string,
  activity: Activity,
  raw: OverviewActivity,
  saved: Activity | undefined,
) {
  const { id, kind, grade } = activity;
  if (!grade || !/^\d+(?:[.,]\d+)?$/.test(grade)) return;
  if (saved?.grade === grade && saved.max !== undefined) {
    activity.max = saved.max;
  } else if (safeToOpen(raw)) {
    try {
      activity.max = await getMaxGrade(baseUrl, kind, id, grade);
    } catch (error) {
      if (!(error instanceof MoodleError)) throw error;
      console.warn('Could not read a maximum grade', error);
    }
  }
}

async function loadActivities(
  baseUrl: string,
  courseId: number,
  saved: Map<number, Activity>,
): Promise<Activity[]> {
  const lists = await Promise.all(
    (['assign', 'quiz'] as const).map(async (kind) =>
      (await getOverview(baseUrl, courseId, kind)).map((raw) => ({
        raw,
        activity: toActivity(raw, kind, baseUrl),
      })),
    ),
  );
  const all = lists.flat();
  // One page at a time, like the courses.
  for (const { raw, activity } of all) {
    await addMax(baseUrl, activity, raw, saved.get(activity.id));
  }
  return all.map((a) => a.activity).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || 0);
}

export function loadTracker(): Promise<TrackerResult> {
  return withMoodle(async (baseUrl) => {
    const fetchedAt = Date.now();
    const courses: Tracker['courses'] = [];
    const previous = (await readTracker(baseUrl))?.courses.flatMap((c) => c.activities) ?? [];
    const saved = new Map(previous.map((a) => [a.id, a]));
    // One course at a time, to go easy on the college's server.
    for (const { id, fullname } of await getCourses(baseUrl)) {
      const name = plainText(fullname);
      try {
        courses.push({ id, name, activities: await loadActivities(baseUrl, id, saved) });
      } catch (error) {
        if (!(error instanceof MoodleError) || error.code !== 'UNEXPECTED_SHAPE') throw error;
        console.warn('Could not load a course', error);
        courses.push({ id, name, activities: [], failed: true });
      }
    }
    const tracker: Tracker = { baseUrl, fetchedAt, courses };
    await browser.storage.local.set({ tracker });
    return { ok: true, tracker };
  });
}
