import { z } from 'zod';
import { loadChanges, newBaseline, readSeen, type Changes } from './changes';
import { plainText, safeUrl, type Item } from './items';
import {
  getCourses,
  getForumPosts,
  getMaxGrade,
  getOverview,
  isGradeTitle,
  MoodleError,
  TIMELINE_DAYS,
  type GradePost,
  type MoodleErrorCode,
  type OverviewActivity,
} from './moodleClient';
import { rememberGrades } from './knownGrades';
import { isMarathon, marathonDate } from './marathons';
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
  /** Set for display only: a quiz that Moodle's homework list no longer asks for. Never saved. */
  finished?: true;
}

/** A board post announcing a review marathon. `date`: the one in its title (ms). */
export type Marathon = GradePost & { date?: number };

export interface Tracker {
  baseUrl: string;
  fetchedAt: number;
  /** Nothing to compare grades and deadlines with yet. */
  firstRun?: true;
  courses: {
    id: number;
    name: string;
    /** Set for display only, when `name` was shortened. Never saved. */
    fullName?: string;
    activities: Activity[];
    failed?: true;
    /** Missing in data saved by an older version: not checked. */
    gradePosts?: GradePost[];
    /** Read from the same board as the grade posts, so `gradePostsFailed` covers both. */
    marathons?: Marathon[];
    gradePostsFailed?: true;
    /** Missing in data saved by an older version: not checked. */
    changes?: Changes;
    changesFailed?: true;
  }[];
}

// Moodle's own texts, compared whole: "טרם הוגש" contains "הוגש".
const SUBMITTED = ['הוגש למתן ציון', 'Submitted for grading'];
const NOT_SUBMITTED = ['טרם הוגש', 'No submission'];

export type StatusLabel = 'graded' | 'submitted' | 'notSubmitted' | 'pastDue' | 'other';

/** Which label an activity gets. 'other' shows Moodle's text as it is. */
export function statusLabel(
  { status, grade, due }: Pick<Activity, 'status' | 'grade' | 'due'>,
  now: number,
): StatusLabel | undefined {
  const submitted = SUBMITTED.includes(status ?? '');
  if (grade && (!status || submitted || status === 'Graded')) return 'graded';
  if (!status) return undefined;
  if (submitted) return 'submitted';
  if (!NOT_SUBMITTED.includes(status)) return 'other';
  return due !== undefined && due < now ? 'pastDue' : 'notSubmitted';
}

export function isOpen(a: Activity, now: number): boolean {
  if (a.finished) return false;
  const label = statusLabel(a, now);
  if (label === 'notSubmitted') return true;
  // Quizzes have no status, and drafts have their own text: open while the date is ahead.
  return (!label || label === 'other') && a.due !== undefined && a.due > now;
}

/**
 * The course page gives quizzes no status, but the homework list leaves out finished ones.
 * Only for dates that the list covers. `list` must not be older than the courses.
 */
export function markFinished(
  courses: Tracker['courses'],
  list: { items: Item[]; fetchedAt: number },
): Tracker['courses'] {
  const waiting = new Set(list.items.map((i) => /\/mod\/quiz\/.*[?&]id=(\d+)/.exec(i.url)?.[1]));
  const end = list.fetchedAt + TIMELINE_DAYS * 86_400_000;
  const finished = (a: Activity) =>
    a.kind === 'quiz' &&
    !a.status &&
    a.due !== undefined &&
    a.due > list.fetchedAt &&
    a.due < end &&
    !waiting.has(String(a.id));
  return courses.map((c) => ({
    ...c,
    activities: c.activities.map((a) => (finished(a) ? { ...a, finished: true as const } : a)),
  }));
}

/** Open work first, soonest first. Then ungraded past-due work, then the rest, both newest first. */
export function displayOrder(activities: Activity[], now: number): Activity[] {
  const rank = (a: Activity) => {
    if (isOpen(a, now)) return 0;
    return !a.grade && statusLabel(a, now) === 'pastDue' ? 1 : 2;
  };
  return [...activities].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 0) return (a.due ?? Infinity) - (b.due ?? Infinity) || 0;
    return (b.due ?? -Infinity) - (a.due ?? -Infinity) || 0;
  });
}

/**
 * Courses by their soonest open due date, then open work without a date and courses that failed,
 * then the rest. Ties keep their order.
 */
export function courseOrder(courses: Tracker['courses'], now: number): Tracker['courses'] {
  const next = (c: Tracker['courses'][number]) =>
    Math.min(
      ...c.activities.filter((a) => isOpen(a, now)).map((a) => a.due ?? Number.MAX_VALUE),
      c.failed ? Number.MAX_VALUE : Infinity,
    );
  // Infinity - Infinity is NaN.
  return [...courses].sort((a, b) => next(a) - next(b) || 0);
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

/** A course's assignments and quizzes, without the maximum grades. */
export async function readActivities(baseUrl: string, courseId: number) {
  const lists = await Promise.all(
    (['assign', 'quiz'] as const).map(async (kind) =>
      (await getOverview(baseUrl, courseId, kind)).map((raw) => ({
        raw,
        activity: toActivity(raw, kind, baseUrl),
      })),
    ),
  );
  return lists.flat();
}

async function loadActivities(
  baseUrl: string,
  courseId: number,
  saved: Map<number, Activity>,
): Promise<Activity[]> {
  const all = await readActivities(baseUrl, courseId);
  // One page at a time, like the courses.
  for (const { raw, activity } of all) {
    await addMax(baseUrl, activity, raw, saved.get(activity.id));
  }
  return all.map((a) => a.activity).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || 0);
}

// Other forums can show a whole post on their main page, and Moodle doesn't tell students the type.
const BOARD_NAME = /הודעות|announcements/i;

/**
 * A course's posts about grades and marathons, from its announcement board. If that can't be read,
 * the posts saved before are kept.
 * Never throws for Moodle failures: the course's assignments must not depend on this.
 */
async function loadBoard(
  baseUrl: string,
  courseId: number,
  saved: { gradePosts: GradePost[]; marathons: Marathon[] },
) {
  const found: GradePost[] = [];
  let failed = false;
  const fail = (error: unknown) => {
    if (!(error instanceof MoodleError)) throw error;
    console.warn('Could not check for grade posts', error);
    failed = true;
  };
  try {
    const forums = await getOverview(baseUrl, courseId, 'forum');
    const boards = forums.filter((f) => BOARD_NAME.test(f.name));
    // A course with forums but no board we recognise counts as not checked.
    failed = forums.length > 0 && !boards.length;
    for (const raw of boards) {
      try {
        const posts = safeToOpen(raw) ? await getForumPosts(baseUrl, raw.cmid) : undefined;
        if (posts) found.push(...posts);
        else failed = true;
      } catch (error) {
        fail(error);
      }
    }
  } catch (error) {
    fail(error);
  }
  // Saved posts stay when the board could not be checked.
  const keep = <T extends GradePost>(fresh: T[], old: T[]) =>
    failed ? [...fresh, ...old.filter((o) => !fresh.some((p) => p.id === o.id))] : fresh;
  return {
    gradePosts: keep(
      found.filter((p) => isGradeTitle(p.title)),
      saved.gradePosts,
    ),
    marathons: keep<Marathon>(
      found
        .filter((p) => isMarathon(p.title))
        .map((p) => ({ ...p, date: marathonDate(p.title, p.at) })),
      saved.marathons,
    ),
    ...(failed && { gradePostsFailed: true as const }),
  };
}

export function loadTracker(): Promise<TrackerResult> {
  return withMoodle(async (baseUrl) => {
    const fetchedAt = Date.now();
    const courses: Tracker['courses'] = [];
    const previous = (await readTracker(baseUrl))?.courses ?? [];
    const saved = new Map(previous.flatMap((c) => c.activities).map((a) => [a.id, a]));
    const firstRun = !(await readSeen(baseUrl));
    // One course at a time, to go easy on the college's server.
    for (const { id, fullname } of await getCourses(baseUrl)) {
      const name = plainText(fullname);
      const old = previous.find((c) => c.id === id);
      const posts = { gradePosts: old?.gradePosts ?? [], marathons: old?.marathons ?? [] };
      try {
        const activities = await loadActivities(baseUrl, id, saved);
        const board = await loadBoard(baseUrl, id, posts);
        const changes = await loadChanges(baseUrl, id, fetchedAt, board.gradePosts, old?.changes);
        courses.push({ id, name, activities, ...board, ...changes });
      } catch (error) {
        if (!(error instanceof MoodleError) || error.code !== 'UNEXPECTED_SHAPE') throw error;
        console.warn('Could not load a course', error);
        const kept = {
          ...posts,
          gradePostsFailed: true as const,
          changes: old?.changes,
          changesFailed: true as const,
        };
        courses.push({ id, name, activities: [], failed: true, ...kept });
      }
    }
    const tracker: Tracker = { baseUrl, fetchedAt, courses, ...(firstRun && { firstRun }) };
    await browser.storage.local.set({ tracker, seen: await newBaseline(tracker) });
    await rememberGrades(baseUrl, courses);
    return { ok: true, tracker };
  });
}
