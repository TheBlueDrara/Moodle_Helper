/**
 * Which tab, course block and group every item of the dashboard belongs to (docs/D8-TABS.md,
 * "Step 2"). Data and flags only: the screen picks the words. Undefined input means "not known".
 */
import { findCourse, shortCourseName } from './courseName';
import { israelDay, israelTime } from './israelTime';
import type { Row } from './moodle/changes';
import { changeOn, type Change } from './moodle/lessonChange';
import { MODULE, normalize, oneEach, safeUrl, type Item } from './moodle/items';
import { isMarathon, marathonDate } from './moodle/marathons';
import { moodleTests } from './moodle/moodleTests';
import { courseUrl, directUrl, type SearchItem, type SearchList } from './moodle/search';
import { ownHash, type OwnTask } from './ownTasks';
import type { PackFile } from './pack';
import { topicOf, type Topic } from './moodle/topics';
import { isOpen, statusLabel, type Activity, type Tracker } from './moodle/tracker';
import type { CourseGrade, Exam, Lesson, Saved } from './yedion/schedule';
import type { Score } from './yedion/score';
import type { Test, TestsData } from './yedion/yedion';
import { byZoom, isVirtual, zoomLink } from './zoomLink';

export interface Input {
  baseUrl: string;
  /** The tracker's courses as shown: after `withShortNames` and `markFinished`. */
  courses?: Tracker['courses'];
  /** The homework list. */
  items?: Item[];
  /** Its last load failed, so what is missing from `items` proves nothing. */
  listFailed?: boolean;
  lessons?: Saved<Lesson>;
  exams?: Saved<Exam>;
  tests?: TestsData;
  courseGrades?: Saved<CourseGrade>;
  scores?: Record<string, Score>;
  files?: SearchList['courses'];
  /** When that list was loaded. */
  filesAt?: number;
  pack?: PackFile[];
  own?: OwnTask[];
  /** Own tasks marked as done just now: they stay where they are. */
  keepOwn?: ReadonlySet<number>;
  /** Module IDs the user hid from the files tab. */
  hidden?: number[];
  /** `whatsNew` of the shown courses. */
  news: Row[];
  /** `knownCourses()` */
  known: string[];
}

export interface Course {
  id: number;
  name: string;
  fullName?: string;
}

/** `course` undefined: no matching Moodle course, and `name` is מידע-נט's. */
export type Block<T> = { key: string; course?: Course; name: string } & T;

interface Entry {
  key: string;
  isNew: boolean;
}

export interface Task extends Entry {
  /** Moodle's module name, when the address shows it. */
  module?: string;
  title: string;
  url: string;
  due?: number;
  /** The deadline moved; `was` undefined: there was none. */
  moved?: { was?: number };
  /** Late tasks only. Missing: we don't know whether Moodle still accepts it. */
  accepted?: true;
  /** The student wrote it: none of Moodle's states is said about it. */
  own?: OwnTask;
  /** A Moodle task that looks like the same homework. */
  twin?: string;
}

export interface Graded extends Entry {
  module: Activity['kind'];
  title: string;
  url: string;
  due?: number;
  grade: string;
  max?: string | null;
}

export type Result = Entry & ({ test: Test; score?: Score } | { work: Graded });

export interface ExamEntry {
  exam: Exam;
  /** Its row in the tests list, when that has something to show. */
  test?: Test;
  score?: Score;
}

/** A row of the grades list that says more than "not yet". */
export type GradeRow = Entry & CourseGrade;

export interface Post extends Entry {
  /** Missing: a new post that is only known by its board. */
  title?: string;
  url: string;
  at?: number;
  topic: Topic;
  marathon?: { date?: number };
}

export interface FileEntry extends Entry {
  id: number;
  name: string;
  module?: string;
  url: string;
  seen?: number;
  tracked?: true;
  /** It is in the study pack. */
  packed?: true;
  /** The user hid it. A file in the study pack is never hidden. */
  hidden?: true;
}

export interface PackRow extends Entry {
  id: number;
  name: string;
  section?: string;
  /** From the current file list, when the file is still there. */
  module?: string;
  /** Missing: gone from Moodle, or a saved address that is not of this Moodle. */
  url?: string;
  note?: string;
  /** The course's list loaded since it was added, and the file is not in it. */
  gone?: true;
}

export interface Slot extends Entry {
  start: number;
  end: number;
  /** `israelDay(start)` */
  day: number;
  title: string;
  running: boolean;
  room?: string;
  zoom?: true;
  url?: string;
  /** `url` is the course page: which Zoom link is this lesson's is not certain. */
  page?: true;
  /** A post says something about this day's schedule. */
  change?: Change;
}

export interface Tasks {
  failed?: true;
  late: Task[];
  open: Task[];
  closed: Task[];
  submitted: Task[];
  other: Task[];
  ownDone: Task[];
  /** Only own tasks know this course, and the course list does not have it. */
  gone?: true;
}
export interface Posts {
  posts: Post[];
}
export interface Tests {
  grades: GradeRow[];
  /** The next exam first. */
  exams: ExamEntry[];
  tests: Result[];
  /** Newest first. */
  tasks: Graded[];
}
export interface Files {
  /** New ones that are not in the pack. */
  fresh: FileEntry[];
  pack: PackRow[];
  /** Only the pack still knows this course. */
  courseGone?: true;
  /** Everything, the new ones too. */
  sections: { name?: string; files: FileEntry[] }[];
}
export interface Week {
  /** On one of the days in `days`. */
  lessons: Slot[];
  later: Slot[];
}

export interface Tab<T> {
  blocks: Block<T>[];
  /** Courses that were checked and have nothing here. */
  empty: Course[];
  count: number;
}

const COLUMNS = 7;
const RECENT_DAYS = 14;
const RECENT_SHOWN = 3;
const NEW_RECENT_SHOWN = 5;
const NOT_FILES = ['assign', 'quiz', 'forum', 'label', 'zoom'];

export const isOfficial = (grade: string) => /^\d+([.,]\d+)?$/.test(grade);

/** An assignment that is really a test, by its title. */
const QUIZ_TITLE = /^\s*ה?(?:בוחן|מבחן|בחינה|מבדק)(?![א-ת])/;

/** מידע-נט's course text without its code number. */
export const bare = (course: string) => course.replace(/^\d+\s+/, '').trim();

/** What is wrong with a saved lessons or exams list, of which `ahead` are not over. */
export function savedState(
  saved: Saved<unknown> | undefined,
  ahead: unknown[],
  oldAfterDays: number,
  now: number,
) {
  return (
    saved && {
      past: saved.items.length > 0 && !ahead.length,
      old: ahead.length > 0 && now - saved.readAt > oldAfterDays * 86_400_000,
    }
  );
}

const brief = ({ id, name, fullName }: Course): Course => ({
  id,
  name,
  ...(fullName && { fullName }),
});

/** A dated event, such as a marathon, that is today in Israel, also when its hour has passed. */
export const eventToday = ({ marathon }: Post, now: number) =>
  marathon?.date !== undefined && israelDay(marathon.date) === israelDay(now);

const marked = (post: Post) => post.isNew;

/** Events of today, then new ones, then newest first: for posts and, by their first one, courses. */
export const comparePosts =
  (now: number, isNew = marked) =>
  (a: Post, b: Post) =>
    Number(eventToday(b, now)) - Number(eventToday(a, now)) ||
    Number(isNew(b)) - Number(isNew(a)) ||
    newest(a, b);

/** The date choice of a tab; a number is that many days. */
export interface DateRange {
  choice: 'all' | '3' | '7' | '14' | 'month' | 'dates';
  /** The date fields, "YYYY-MM-DD" or empty. */
  from: string;
  to: string;
}

/** Noon in Israel of a date field's day; an empty or half-typed field is no limit. */
function fieldDay(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return day ? israelTime(year!, month!, day, 12) : undefined;
}

/** The two date fields as moments, swapped when "from" is the later one. */
export function dateEnds({ from, to }: DateRange): [number | undefined, number | undefined] {
  const ends = [fieldDay(from), fieldDay(to)] as [number | undefined, number | undefined];
  return ends[0] !== undefined && ends[1] !== undefined && ends[0] > ends[1]
    ? [ends[1], ends[0]]
    : ends;
}

/** Which way from today the choices look. */
export type Direction = 'back' | 'ahead' | 'both';

/** What the date filter has to know about an item. */
export interface Dated {
  at?: number;
  isNew?: boolean;
  /** The short ranges keep it whatever its date. */
  keep?: boolean;
  /** What to say about it when it is hidden. */
  why?: (Why | false | undefined)[];
  /** Without a date the short ranges hide it too, and that alone is not worth a warning. */
  drop?: boolean;
}

/** In the order they are named. */
const WHY = [
  'whyNew',
  'whyUndated',
  'whyLate',
  'whySoon',
  'whyEvents',
  'whyExams',
  'whyChanged',
  'whyAppeal',
  'whyLessons',
] as const;
export type Why = (typeof WHY)[number];

/** `why`: what is important among the hidden ones. */
export function filterByDate<T>(
  items: T[],
  range: DateRange,
  now: number,
  direction: Direction,
  dated: (item: T) => Dated,
) {
  const { choice } = range;
  const today = israelDay(now);
  const [from, to] = choice === 'dates' ? dateEnds(range) : [];
  const filtering =
    choice !== 'all' && (choice !== 'dates' || from !== undefined || to !== undefined);
  const fits = (item: T) => {
    if (!filtering) return true;
    const { at, isNew, keep, drop } = dated(item);
    const strict = choice === 'month' || choice === 'dates';
    if (at === undefined) return !strict && (!drop || !!isNew || !!keep);
    const day = israelDay(at);
    if (choice === 'dates') {
      return (
        (from === undefined || day >= israelDay(from)) && (to === undefined || day <= israelDay(to))
      );
    }
    const later = day - today;
    const away = direction === 'back' ? -later : direction === 'ahead' ? later : Math.abs(later);
    if (choice === 'month') return away > 30;
    // The short ranges never lose what still matters.
    if (isNew || keep) return true;
    if (direction === 'back') return away < Number(choice);
    // Ahead includes day N itself.
    return away >= 0 && away <= Number(choice);
  };
  const shown = items.filter(fits);
  const hidden = items.filter((item) => !fits(item));
  const found = new Set(
    hidden.flatMap((item) => {
      const { at, isNew, why = [], drop } = dated(item);
      return [isNew && 'whyNew', at === undefined && !drop && 'whyUndated', ...why];
    }),
  );
  return { filtering, shown, hidden, why: WHY.filter((key) => found.has(key)) };
}

/** A message by its posting day; a marathon that is still ahead stays. */
export const datedPost =
  (now: number, isNew = marked) =>
  (post: Post): Dated => {
    const date = post.marathon?.date;
    const ahead = date !== undefined && israelDay(date) >= israelDay(now);
    return { at: post.at, isNew: isNew(post), keep: ahead, why: [ahead && 'whyEvents'] };
  };

/** The appeal date is over. Without a date there is nothing to wait for. */
export function appealPassed(appealBy: string, now: number) {
  if (!appealBy) return true;
  const date = appealDate(appealBy);
  return date !== undefined && israelDay(date) < israelDay(now);
}

export function appealDate(text: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  return match ? israelTime(Number(match[3]), Number(match[2]), Number(match[1])) : undefined;
}

const newestOf = (tests: Result[], tasks: Graded[]) =>
  Math.max(
    0,
    ...tasks.map((t) => t.due ?? 0),
    ...tests.map((r) => ('work' in r ? r.work.due : appealDate(r.test.appealBy)) ?? 0),
  );

/** The newest result of a course. */
const newestIn = ({ tests, tasks }: Tests) => newestOf(tests, tasks);

/** A grade from Moodle or מידע-נט. Not a calculated score: saving one must not move its course. */
const hasGrade = ({ grades, tests, tasks }: Tests) =>
  grades.some((g) => isOfficial(g.grade)) ||
  tasks.length > 0 ||
  tests.some((r) => 'work' in r || isOfficial(r.test.grade));

export const TESTS_VIEWS = ['all', 'grades', 'exams'] as const;
export type TestsView = (typeof TESTS_VIEWS)[number];

/** What a filter of the tests tab shows. `blocks`: the tab's, whose exams are the future ones. */
export function testsView(blocks: Block<Tests>[], view: TestsView): Block<Tests>[] {
  if (view === 'exams') {
    return blocks
      .filter((b) => b.exams.length)
      .map((b) => ({ ...b, grades: [], tests: [], tasks: [] }))
      .sort((a, b) => a.exams[0]!.exam.start - b.exams[0]!.exam.start);
  }
  if (view === 'grades') {
    return blocks
      .map((b) => {
        // A test with files or a grade belongs here also while its exam is ahead.
        const ahead: Result[] = b.exams.flatMap(({ test, score }) =>
          test ? [{ key: test.key, isNew: false, test, score }] : [],
        );
        return { ...b, exams: [], tests: [...ahead, ...b.tests] };
      })
      .filter((b) => b.grades.length || b.tests.length || b.tasks.length)
      .sort((a, b) => Number(hasGrade(b)) - Number(hasGrade(a)) || newestIn(b) - newestIn(a));
  }
  return blocks;
}

/** A course's "new or updated lately": not the study pack, and no hidden files. */
export function recentFiles(
  files: FileEntry[],
  now: number,
  shown = (file: FileEntry) => !file.hidden,
) {
  const lately = ({ seen }: FileEntry) =>
    seen !== undefined && israelDay(now) - israelDay(seen) <= RECENT_DAYS;
  return files
    .filter((f) => !f.packed && shown(f) && (f.isNew || lately(f)))
    .sort((a, b) => Number(b.isNew) - Number(a.isNew) || (b.seen ?? 0) - (a.seen ?? 0))
    .filter((f, i) => i < RECENT_SHOWN || (f.isNew && i < NEW_RECENT_SHOWN));
}

/** Blocks by Moodle course, or by name where no course matched. */
function grouper<T extends object>(content: () => T) {
  const blocks = new Map<string, Block<T>>();
  return {
    at(course: Course | undefined, name = course!.name): Block<T> {
      const key = course ? String(course.id) : `name:${name}`;
      let block = blocks.get(key);
      if (!block) {
        blocks.set(key, (block = { key, course: course && brief(course), name, ...content() }));
      }
      return block;
    },
    all: () => [...blocks.values()],
  };
}

function tab<T>(
  blocks: Block<T>[],
  checked: Course[],
  entries: (block: Block<T>) => Entry[],
): Tab<T> {
  const used = new Set(blocks.map((b) => b.course?.id));
  return {
    blocks,
    empty: checked.filter((c) => !used.has(c.id)).map(brief),
    count: blocks.flatMap(entries).filter((e) => e.isNew).length,
  };
}

const min = (values: number[]) => Math.min(Infinity, ...values);
const soonest = (a: { due?: number }, b: { due?: number }) =>
  (a.due ?? Number.MAX_VALUE) - (b.due ?? Number.MAX_VALUE);
const newest = (a: { due?: number; at?: number }, b: { due?: number; at?: number }) =>
  (b.due ?? b.at ?? 0) - (a.due ?? a.at ?? 0);

export function buildTabs(input: Input, now: number) {
  const { baseUrl, items, lessons, exams, tests, news, known } = input;
  const today = israelDay(now);
  const courses = input.courses ?? [];
  const byId = new Map<number, Course>(courses.map((c) => [c.id, brief(c)]));

  const moved = new Map<string, { was?: number }>();
  const newGrades = new Set<string>();
  /** New files by module id. What is left after the other tabs goes to חומרי לימוד. */
  const newFiles = new Map<number, Extract<Row, { kind: 'file' }>>();
  for (const row of news) {
    const id = Number(row.key.slice(row.key.indexOf('-') + 1));
    if (row.kind === 'deadline') moved.set(`mod-${id}`, { was: row.was });
    if (row.kind === 'grade') newGrades.add(`mod-${id}`);
    if (row.kind === 'file') newFiles.set(id, row);
  }
  /** Whether an item that lives elsewhere has a new file; it is then not listed in the files tab. */
  const takeFile = (id: number) => newFiles.delete(id);

  // The homework list, by module: two events of one activity make one entry.
  const listed = new Map<string, { item: Item; module?: string; id?: number }>();
  const meetings: Item[] = [];
  for (const item of oneEach(items ?? [], now)) {
    if (item.kind === 'meeting') {
      meetings.push(item);
      continue;
    }
    const match = MODULE.exec(item.url);
    const id = match ? Number(match[2]) : undefined;
    const key = id === undefined ? `event-${item.id}` : `mod-${id}`;
    listed.set(key, { item, module: match?.[1], id });
  }
  const listKnown = !!items && !input.listFailed;

  // Exams and tests: מידע-נט names, matched to Moodle courses.
  const fullNames = courses.map((c) => ({ name: c.fullName ?? c.name, course: byId.get(c.id)! }));
  const match = (title: string) => {
    const own = title.replace(/^\d+\s+/, '').replace(/^תר['׳]\s*/, '');
    const name = known
      .filter((k) => k && `${own} `.startsWith(`${k} `))
      .sort((a, b) => b.length - a.length)[0];
    const course = findCourse(title, fullNames, known)?.course;
    return [course, course?.name ?? name ?? own] as const;
  };

  // מטלות and the graded work.
  const tasks = grouper<Tasks>(() => ({
    late: [],
    open: [],
    closed: [],
    submitted: [],
    other: [],
    ownDone: [],
  }));
  const results = grouper<Tests>(() => ({
    grades: [],
    exams: [],
    tests: [],
    tasks: [],
  }));

  for (const course of courses) {
    if (course.failed) tasks.at(byId.get(course.id)!).failed = true;
    for (const activity of course.activities) {
      const key = `mod-${activity.id}`;
      const entry = listed.get(key);
      listed.delete(key);
      const { kind: module, title, url, grade, max } = activity;
      const due = activity.due ?? entry?.item.at;
      const file = takeFile(activity.id);
      if (grade) {
        const isNew = newGrades.has(key) || moved.has(key) || file;
        const graded = { key, module, title, url, due, grade, max, isNew };
        const block = results.at(course);
        if (module === 'quiz' || QUIZ_TITLE.test(title)) {
          block.tests.push({ key, isNew, work: graded });
        } else block.tasks.push(graded);
        continue;
      }
      const task: Task = {
        key,
        module,
        title,
        url,
        due,
        moved: moved.get(key),
        isNew: moved.has(key) || file,
      };
      const dated = { ...activity, due };
      const label = statusLabel(dated, now);
      const block = tasks.at(course);
      if (activity.finished) block.other.push(task);
      else if (isOpen(dated, now)) block.open.push(task);
      else if (label === 'submitted') block.submitted.push(task);
      // Without "not submitted" from Moodle, only the homework list says that it is still wanted.
      else if (label === 'pastDue' || (entry && due! < now)) {
        if (entry?.item.actionable) block.late.push({ ...task, accepted: true });
        else if (entry || listKnown) block.closed.push(task);
        else block.late.push(task);
      } else block.other.push(task);
    }
  }

  // What only the homework list has: other activity types, and courses that did not load.
  for (const [key, { item, module, id }] of listed) {
    const task: Task = {
      key,
      module,
      title: item.title,
      url: item.url,
      due: item.at,
      isNew: id !== undefined && takeFile(id),
    };
    const block = tasks.at(byId.get(item.course.id) ?? item.course);
    if (item.at >= now) block.open.push(task);
    else if (item.actionable) block.late.push({ ...task, accepted: true });
    else block.closed.push(task);
  }

  const useful = (t: Test) => Number(t.notebook || t.solution || isOfficial(t.grade));
  // An exam and its row in the tests list are one thing while it is ahead.
  const sameExam = (test: Test, exam: Exam) =>
    bare(test.course) === bare(exam.course) &&
    test.name.trim() === exam.type.trim() &&
    test.sitting.trim() === exam.sitting.trim();
  const onExam = new Set<Test>();
  for (const exam of exams?.items ?? []) {
    if (israelDay(exam.start) < today) continue;
    const test = tests?.tests.find((t) => !onExam.has(t) && sameExam(t, exam));
    if (test) onExam.add(test);
    results
      .at(...match(exam.course))
      .exams.push(
        test && useful(test) ? { exam, test, score: input.scores?.[test.key] } : { exam },
      );
  }
  for (const test of [...(tests?.tests ?? [])].sort((a, b) => useful(b) - useful(a))) {
    if (onExam.has(test)) continue;
    const score = input.scores?.[test.key];
    results.at(...match(test.course)).tests.push({ key: test.key, isNew: false, test, score });
  }
  // The course grades. What no Moodle course matches is listed apart.
  const extra: GradeRow[] = [];
  for (const [i, grade] of (input.courseGrades?.items ?? []).entries()) {
    if (!grade.grade || grade.grade === 'טרם') continue;
    const row = { key: `grade-${i}`, isNew: false, ...grade };
    const [course] = match(grade.course);
    if (course) results.at(course).grades.push(row);
    else extra.push(row);
  }
  // Tests keep their order; graded quizzes follow, newest first.
  for (const { tests } of results.all()) {
    tests.sort(
      (a, b) =>
        Number('work' in a) - Number('work' in b) ||
        ('work' in a && 'work' in b ? newest(a.work, b.work) : 0),
    );
  }

  // הודעות
  const posts = grouper<Posts>(() => ({ posts: [] }));
  const post = (
    id: number,
    title: string | undefined,
    at: number | undefined,
    isNew: boolean,
    url = `${baseUrl}/mod/forum/discuss.php?d=${id}`,
  ): Post => ({
    key: title === undefined ? `board-${id}` : `post-${id}`,
    title,
    url,
    at,
    isNew,
    topic: title === undefined ? 'general' : topicOf(title),
    ...(title !== undefined &&
      isMarathon(title) && { marathon: { date: marathonDate(title, at) } }),
  });
  const newPosts = news.filter((r) => r.kind === 'post');
  const onList = new Set<string>();
  const isNewPost = new Set(newPosts.filter((r) => r.title !== undefined).map((r) => r.key));
  for (const course of courses) {
    for (const { id, title, at } of course.posts ?? []) {
      const key = `post-${id}`;
      onList.add(key);
      posts.at(course).posts.push(post(id, title, at, isNewPost.has(key)));
    }
  }
  // New posts that the list does not have (any more), and whole boards.
  for (const row of newPosts) {
    if (row.title !== undefined && onList.has(row.key)) continue;
    const id = Number(row.key.slice('post-'.length));
    posts.at(row.course).posts.push(post(id, row.title, row.at, true, row.url));
  }

  // מערכת שעות
  const slots: { course?: Course; name: string; slot: Slot }[] = [];
  const slot = (start: number, end: number) => ({
    start,
    end,
    day: israelDay(start),
    running: start <= now,
  });
  for (const lesson of lessons?.items ?? []) {
    if (lesson.end <= now) continue;
    const [course, name] = match(lesson.title);
    const { title, room, start, end } = lesson;
    const key = `lesson-${start}-${title}`;
    slots.push({
      course,
      name,
      slot: { key, title, room, isNew: false, ...slot(start, end) },
    });
  }
  const lessonSlots = [...slots];
  for (const item of meetings) {
    const end = item.at + item.durationMs;
    const course = byId.get(item.course.id) ?? item.course;
    const id = MODULE.exec(item.url)?.[2];
    const { title, url } = item;
    const during = lessonSlots.filter(
      (s) =>
        s.course?.id === course.id &&
        item.at < s.slot.end &&
        Math.max(end, item.at + 1) > s.slot.start,
    );
    if (!during.length && end <= now) continue;
    const isNew = id !== undefined && takeFile(Number(id));
    for (const { slot } of during) Object.assign(slot, { url, zoom: true });
    // Marked once, however many lessons share the meeting.
    if (during.length) during[0]!.slot.isNew ||= isNew;
    else {
      const key = `zoom-${item.id}`;
      slots.push({
        course,
        name: course.name,
        slot: { key, title, url, zoom: true, isNew, ...slot(item.at, end) },
      });
    }
  }
  for (const { course, slot } of lessonSlots) {
    if (!byZoom(slot.start, slot.room)) continue;
    // A virtual room says no more than the link does.
    if (isVirtual(slot.room)) delete slot.room;
    slot.zoom = true;
    if (slot.url || !course) continue;
    const found = input.files?.find((c) => c.id === course.id)?.items ?? [];
    slot.url = zoomLink(found, slot.start);
    if (!slot.url) Object.assign(slot, { url: courseUrl(baseUrl, course.id), page: true });
  }
  slots.sort((a, b) => a.slot.start - b.slot.start);
  const postsOf = new Map(courses.map((c) => [c.id, c.posts]));
  for (const { course, slot } of slots) {
    if (course) slot.change = changeOn(postsOf.get(course.id), slot.day, baseUrl);
  }
  const all = [...new Set(slots.map((s) => s.slot.day))];
  // The coming week; with nothing in it, the next days that have something.
  const near = all.filter((day) => day < today + COLUMNS);
  const days = (near.length ? near : all).slice(0, COLUMNS);
  const week = grouper<Week>(() => ({ lessons: [], later: [] }));
  for (const { course, name, slot } of slots) {
    week.at(course, name)[days.includes(slot.day) ? 'lessons' : 'later'].push(slot);
  }

  // חומרי לימוד
  type Listed = FileEntry & { section?: string };
  const files = grouper<{ all: Listed[]; pack: PackRow[]; courseGone?: true }>(() => ({
    all: [],
    pack: [],
  }));
  const byFile = new Map<number, Listed>();
  const addFile = (course: Course, file: Omit<Listed, 'key'>) => {
    const entry = { key: `file-${file.id}`, ...file, url: directUrl(file.url) };
    byFile.set(file.id, entry);
    files.at(course).all.push(entry);
  };
  for (const course of input.files ?? []) {
    for (const item of course.items) {
      if (NOT_FILES.includes(item.module ?? '')) continue;
      const { id, name, module, section, url, seen, tracked }: SearchItem = item;
      const isNew = takeFile(id);
      const shown = byId.get(course.id) ?? brief(course);
      addFile(shown, { id, name, module, section, url, seen, tracked, isNew });
    }
  }
  for (const [id, row] of newFiles) {
    addFile(row.course, { id, name: row.title, url: row.url, isNew: true });
  }

  const listCourses = new Map((input.files ?? []).map((c) => [c.id, c]));
  // Without the tracker and the list, nothing says which courses the student has.
  const coursesKnown = !!input.courses || !!input.files;
  for (const saved of input.pack ?? []) {
    const { id, note } = saved;
    const inList = listCourses.get(saved.course.id);
    const enrolled = byId.get(saved.course.id) ?? (inList && brief(inList));
    const block = files.at(
      enrolled ?? {
        id: saved.course.id,
        name: shortCourseName(saved.course.name, known),
        fullName: saved.course.name,
      },
    );
    if (!enrolled && coursesKnown) block.courseGone = true;
    const entry = byFile.get(id);
    if (entry) entry.packed = true;
    const gone = !entry && !!inList && !inList.failed && (input.filesAt ?? 0) > saved.added;
    const own = safeUrl(saved.url, baseUrl) === saved.url ? directUrl(saved.url) : undefined;
    block.pack.push({
      key: `file-${id}`,
      id,
      name: entry?.name ?? saved.name,
      section: entry?.section ?? saved.section,
      module: entry?.module,
      url: gone ? undefined : (entry?.url ?? own),
      note,
      isNew: !!entry?.isNew,
      ...(gone && { gone }),
    });
  }

  for (const id of input.hidden ?? []) {
    const entry = byFile.get(id);
    if (entry && !entry.packed) entry.hidden = true;
  }

  for (const own of input.own ?? []) {
    const course = byId.get(own.course.id) ?? {
      id: own.course.id,
      name: shortCourseName(own.course.name, known),
      fullName: own.course.name,
    };
    const block = tasks.at(course);
    const done = own.done !== undefined;
    const title = normalize(own.title);
    const twin =
      !done &&
      [...block.late, ...block.open, ...block.closed, ...block.submitted, ...block.other].find(
        (t) =>
          !t.own &&
          ((t.due !== undefined && israelDay(t.due) === israelDay(own.at)) ||
            (!!title && normalize(t.title) === title)),
      );
    const task: Task = {
      key: `own-${own.id}`,
      title: own.title,
      url: ownHash(own),
      due: own.at,
      isNew: false,
      own,
      ...(twin && { twin: twin.title }),
    };
    if (done && !input.keepOwn?.has(own.id)) block.ownDone.push(task);
    else if (own.at < now) block.late.push(task);
    else block.open.push(task);
  }

  // Order, folds, and the courses with nothing.
  const loaded = courses.filter((c) => !c.failed);
  const read = (saved?: { unreadable?: true }) => !!saved && !saved.unreadable;

  const taskBlocks = tasks.all();
  for (const block of taskBlocks) {
    block.late.sort(soonest);
    block.open.sort(soonest);
    for (const folded of [block.closed, block.submitted, block.other, block.ownDone]) {
      folded.sort(newest);
    }
    const all = [...block.late, ...block.open, ...block.closed, ...block.submitted, ...block.other];
    const gone =
      input.courses &&
      !byId.has(block.course!.id) &&
      [...all, ...block.ownDone].every((t) => t.own);
    if (gone) block.gone = true;
  }
  const nextOpen = (b: Block<Tasks>) =>
    min([...b.open.map((t) => t.due ?? Number.MAX_VALUE), ...(b.failed ? [Number.MAX_VALUE] : [])]);
  // Infinity - Infinity is NaN.
  taskBlocks.sort(
    (a, b) => Number(!a.late.length) - Number(!b.late.length) || nextOpen(a) - nextOpen(b) || 0,
  );

  const nextExam = (exams: ExamEntry[]) => min(exams.map((e) => e.exam.start));
  const testBlocks = results
    .all()
    .sort(
      (a, b) =>
        Number(!a.course) - Number(!b.course) ||
        nextExam(a.exams) - nextExam(b.exams) ||
        newestOf(b.tests, b.tasks) - newestOf(a.tests, a.tasks),
    )
    .map((b): Block<Tests> => ({
      ...b,
      exams: [...b.exams].sort((x, y) => x.exam.start - y.exam.start),
      tasks: [...b.tasks].sort(newest),
    }));

  const postBlocks = posts.all();
  const byPost = comparePosts(now);
  for (const block of postBlocks) block.posts.sort(byPost);
  postBlocks.sort((a, b) => byPost(a.posts[0]!, b.posts[0]!));

  const fileBlocks = files
    .all()
    // By any new file, in the pack or not: a star must not move its course.
    .sort(
      (a, b) =>
        Number(!!a.courseGone) - Number(!!b.courseGone) ||
        Number(!a.all.some((f) => f.isNew)) - Number(!b.all.some((f) => f.isNew)) ||
        a.name.localeCompare(b.name, 'he'),
    )
    .map(({ all, ...block }): Block<Files> => {
      const sections = new Map<string | undefined, FileEntry[]>();
      for (const { section, ...file } of all) {
        if (!sections.has(section)) sections.set(section, []);
        sections.get(section)!.push(file);
      }
      return {
        ...block,
        fresh: all.filter((f) => f.isNew && !f.packed),
        sections: [...sections].map(([name, files]) => ({ name, files })),
      };
    });
  const listedCourses = new Set((input.files ?? []).filter((c) => !c.failed).map((c) => c.id));
  // Tests that only Moodle announces. An exam of מידע-נט on the same day is the same one.
  const examDays = new Set(
    (exams?.items ?? []).map((e) => `${match(e.course)[0]?.id} ${israelDay(e.start)}`),
  );
  const told = moodleTests(courses, baseUrl, now)
    .filter((t) => !examDays.has(`${t.course.id} ${t.day}`))
    .map((t) => ({ ...t, course: byId.get(t.course.id)! }));

  // The thin line above the tabs.
  const first = <B extends Block<object>, E>(
    blocks: B[],
    entries: (block: B) => E[],
    at: (entry: E) => number,
  ) =>
    blocks
      .flatMap((block) =>
        entries(block).map((entry) => ({ entry, course: block.course, name: block.name })),
      )
      .sort((a, b) => at(a.entry) - at(b.entry))[0];
  const weekBlocks = week.all();

  const exam = first(
    testBlocks,
    (b) => b.exams,
    (e) => e.exam.start,
  );
  const sooner = told[0];
  // It stands for "the next exam" only beside a loaded list, and on an exam's day only by its hour.
  const toldFirst =
    !!exams &&
    !!sooner &&
    (!exam ||
      sooner.day < israelDay(exam.entry.exam.start) ||
      (sooner.day === israelDay(exam.entry.exam.start) &&
        sooner.timed &&
        sooner.start < exam.entry.exam.start));

  return {
    told,
    line: {
      task: first(
        taskBlocks,
        (b) => b.open.filter((t) => t.due !== undefined && t.due >= now && !t.own?.done),
        (t) => t.due!,
      ),
      late: taskBlocks.reduce((sum, b) => sum + b.late.filter((t) => !t.own?.done).length, 0),
      /** How many of them are the student's own. */
      lateOwn: taskBlocks.reduce(
        (sum, b) => sum + b.late.filter((t) => t.own && !t.own.done).length,
        0,
      ),
      /** The first course with late work. */
      lateIn: taskBlocks.find((b) => b.late.some((t) => !t.own?.done))?.course?.id,
      lesson: first(
        weekBlocks,
        (b) => [...b.lessons, ...b.later],
        (l) => l.start,
      ),
      exam: toldFirst ? undefined : exam,
      told: toldFirst ? sooner : undefined,
    },
    tasks: tab(taskBlocks, loaded, (b) => [
      ...b.late,
      ...b.open,
      ...b.closed,
      ...b.submitted,
      ...b.other,
      ...b.ownDone,
    ]),
    posts: tab(
      postBlocks,
      courses.filter((c) => c.posts && !c.postsFailed),
      (b) => b.posts,
    ),
    tests: {
      ...tab(testBlocks, read(tests) && read(exams) ? loaded : [], (b) => [...b.tests, ...b.tasks]),
      extra,
    },
    files: tab(
      fileBlocks,
      loaded.filter((c) => listedCourses.has(c.id)),
      (b) => [...b.fresh.filter((f) => !f.hidden), ...b.pack],
    ),
    week: {
      // No course is named as having no lessons.
      ...tab(weekBlocks, [], (b) => [...b.lessons, ...b.later]),
      days,
    },
  };
}
