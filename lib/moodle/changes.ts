import { plainText, safeUrl } from './items';
import {
  getCourseState,
  getUpdatesSince,
  isGradeTitle,
  MoodleError,
  type Post,
} from './moodleClient';
import type { Activity, Tracker } from './tracker';

export interface Changes {
  /** When they were found (ms): what was found before "Seen" is not shown again. */
  at: number;
  files: { id: number; title: string; url: string }[];
  /** `title`: a post found on the board's list. Without it, `url` is the board. */
  posts: { id: number; url: string; title?: string; at?: number }[];
}

export interface Seen {
  baseUrl: string;
  courses: Record<
    number,
    { since: number; baseline: Record<number, Pick<Activity, 'due' | 'grade'>> }
  >;
}

const WEEK = 7 * 86_400_000;

export async function readSeen(baseUrl: string): Promise<Seen | undefined> {
  const { seen } = await browser.storage.local.get('seen');
  const stored = seen as Seen | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

async function findChanges(
  baseUrl: string,
  courseId: number,
  since: number,
  posts: Post[],
): Promise<Omit<Changes, 'at'>> {
  // Every other update is noise, or something the user did.
  const changed = (await getUpdatesSince(baseUrl, courseId, since)).flatMap((instance) => {
    if (instance.contextlevel !== 'module') return [];
    const file = instance.updates.some((u) => u.name === 'contentfiles');
    const talk = instance.updates.find((u) => u.name === 'discussions' && u.itemids?.length);
    return file || talk ? [{ id: instance.id, file, talk }] : [];
  });
  const found: Omit<Changes, 'at'> = { files: [], posts: [] };
  if (!changed.length) return found;
  const modules = new Map(
    (await getCourseState(baseUrl, courseId)).cm.map((m) => [Number(m.id), m]),
  );
  for (const { id, file, talk } of changed) {
    const module = modules.get(id);
    // Not in the state: hidden from the user.
    if (!module) continue;
    if (file) {
      const url = module.url
        ? safeUrl(module.url, baseUrl)
        : `${baseUrl}/course/view.php?id=${courseId}`;
      found.files.push({ id, title: plainText(module.name), url });
    }
    let other = false;
    for (const discussion of talk?.itemids ?? []) {
      const post = posts.find((p) => p.id === discussion);
      if (!post) other = true;
      else {
        const url = `${baseUrl}/mod/forum/discuss.php?d=${post.id}`;
        found.posts.push({ id: post.id, url, title: post.title, at: post.at });
      }
    }
    if (other) {
      // Not on the list page: one row per board.
      const at = talk!.timeupdated ? talk!.timeupdated * 1000 : undefined;
      found.posts.push({ id, url: `${baseUrl}/mod/forum/view.php?id=${id}`, at });
    }
  }
  return found;
}

/**
 * One course's new files and posts since the last "Seen". If that can't be checked, the older
 * ones are kept. Never throws for Moodle failures, like the board.
 */
export async function loadChanges(
  baseUrl: string,
  courseId: number,
  now: number,
  posts: Post[],
  saved: Changes | undefined,
): Promise<{ changes?: Changes; changesFailed?: true }> {
  // Read per course: "Seen" may be pressed while the refresh runs.
  const since = (await readSeen(baseUrl))?.courses[courseId]?.since ?? now - WEEK;
  try {
    return { changes: { at: now, ...(await findChanges(baseUrl, courseId, since, posts)) } };
  } catch (error) {
    if (!(error instanceof MoodleError)) throw error;
    console.warn('Could not check what is new', error);
    return { changes: saved, changesFailed: true };
  }
}

const snapshot = (activities: Activity[]) =>
  Object.fromEntries(activities.map(({ id, due, grade }) => [id, { due, grade }]));

/** The saved "Seen", plus a starting point for every course that has none yet. */
export async function newBaseline({ baseUrl, fetchedAt, courses }: Tracker): Promise<Seen> {
  const seen = (await readSeen(baseUrl)) ?? { baseUrl, courses: {} };
  for (const course of courses) {
    if (course.failed) continue;
    seen.courses[course.id] ??= {
      since: fetchedAt - WEEK,
      baseline: snapshot(course.activities),
    };
  }
  return seen;
}

export const isChecked = (c: Tracker['courses'][number]) =>
  !c.failed && !c.changesFailed && !!c.changes;

/**
 * Everything on screen becomes seen. Where files and posts could not be checked, their start stays,
 * and a course that failed to load keeps everything.
 */
export function markSeen(tracker: Tracker, seen: Seen | undefined): Seen {
  const courses = { ...seen?.courses };
  for (const course of tracker.courses.filter((c) => !c.failed)) {
    const since = isChecked(course)
      ? tracker.fetchedAt
      : (courses[course.id]?.since ?? tracker.fetchedAt - WEEK);
    courses[course.id] = { since, baseline: snapshot(course.activities) };
  }
  return { baseUrl: tracker.baseUrl, courses };
}

export type Row = {
  key: string;
  course: Tracker['courses'][number];
  url: string;
} & (
  | { kind: 'deadline'; title: string; was?: number; now?: number }
  | { kind: 'grade'; title: string; grade: string; max?: string | null }
  | { kind: 'post'; title?: string; at?: number }
  | { kind: 'file'; title: string }
);

type PostRow = Extract<Row, { kind: 'post' }>;
const newestFirst = (a: PostRow, b: PostRow) => (b.at ?? -Infinity) - (a.at ?? -Infinity) || 0;

/**
 * Moved deadlines, new grades, grade posts (newest first), grade files, then the rest: other posts
 * with a title (newest first), boards and files.
 */
export function whatsNew(tracker: Tracker, seen: Seen | undefined): Row[] {
  const deadlines: Row[] = [];
  const grades: Row[] = [];
  const gradePosts: PostRow[] = [];
  const titled: PostRow[] = [];
  const gradeFiles: Row[] = [];
  const others: Row[] = [];
  for (const course of tracker.courses) {
    const start = seen?.courses[course.id];
    for (const { id, title, url, due, grade, max } of start ? course.activities : []) {
      const old = start!.baseline[id];
      const row = { course, title, url };
      if (old && old.due !== due) {
        deadlines.push({ ...row, key: `due-${id}`, kind: 'deadline', was: old.due, now: due });
      }
      if (grade && old?.grade !== grade) {
        grades.push({ ...row, key: `grade-${id}`, kind: 'grade', grade, max });
      }
    }
    const { changes } = course;
    if (!changes || (start && changes.at <= start.since)) continue;
    for (const post of changes.posts) {
      const row = { ...post, course, key: `post-${post.id}`, kind: 'post' as const };
      if (!post.title) others.push(row);
      else (isGradeTitle(post.title) ? gradePosts : titled).push(row);
    }
    for (const file of changes.files) {
      const row = { ...file, course, key: `file-${file.id}`, kind: 'file' as const };
      (isGradeTitle(file.title) ? gradeFiles : others).push(row);
    }
  }
  gradePosts.sort(newestFirst);
  titled.sort(newestFirst);
  return [...deadlines, ...grades, ...gradePosts, ...gradeFiles, ...titled, ...others];
}
