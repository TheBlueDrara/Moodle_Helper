import { findCourse, knownCourses } from './courseName';
import { dayWords, israelDate, israelTime, israelDay } from './israelTime';
import { groupHomework, oneEach, type Item } from './moodle/items';
import { ownHash, ownItems, readOwn, type OwnTask } from './ownTasks';
import { t } from './page';
import { readCache } from './moodle/refresh';
import { readTracker } from './moodle/tracker';
import { getBaseUrl, hasAccess, reminderDays, remindersEnabled } from './settings';
import { knownRoom, type Exam, type Saved } from './yedion/schedule';
import { YEDION_ORIGIN, type TestsData } from './yedion/yedion';
import { appealDate, bare, isOfficial } from './tabs';

const HOUR = 3_600_000;
const BADGE_WINDOW = 48 * HOUR;

/** Open homework that is overdue or due within 48 hours. Closed work never counts. */
export function badgeFor(items: Item[], now: number): { text: string; color: string } {
  const { overdue, today, week } = groupHomework(items, now);
  const soon = [...today, ...week].filter((i) => i.at <= now + BADGE_WINDOW);
  const count = overdue.length + soon.length;
  return { text: count ? String(count) : '', color: overdue.length ? '#b3261e' : '#1d4e89' };
}

interface Reminder {
  /** The second part is the deadline, so a moved one gets a new reminder. */
  key: string;
  title: string;
  message: string;
}

/** Also puts the badge up to date: both come from the same saved homework. */
async function homework(now: number, until: number): Promise<Reminder[]> {
  const baseUrl = await getBaseUrl();
  const access = !!baseUrl && (await hasAccess(baseUrl));
  const cache = access ? await readCache(baseUrl) : undefined;
  const own = access ? await readOwn(baseUrl) : [];
  const items = cache?.items ?? [];
  const { text, color } = badgeFor([...items, ...ownItems(own)], now);
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeText({ text });
  const listed = oneEach(
    items.filter((i) => i.kind === 'homework'),
    now,
  )
    .filter((i) => i.at > now && i.at <= until)
    .map((item) => {
      const { day, date } = dayWords(item.at, now, t('locale'));
      return {
        key: `${item.id}:${item.at}`,
        title: `${t('reminderTitle')} ${day} · ${date}`,
        message: `${item.title}\n${item.course.name}\n${t('examTime')} ${clock(item.at)}`,
      };
    });
  // None when the date was already that close as it was chosen: the student has just typed it.
  const mine = own.filter(
    (task) => !task.done && task.at > now && task.at <= until && task.at - task.dated > until - now,
  );
  return [...listed, ...mine.map((task) => ownReminder(task, now))];
}

function ownReminder(task: OwnTask, now: number): Reminder {
  const { day, date } = dayWords(task.at, now, t('locale'));
  return {
    key: `own:${task.at}:${task.id}`,
    title: `${t('ownPrefix')} ${day} · ${date}`,
    message: [isolate(task.title), isolate(task.course.name), t('ownNotMoodle')].join('\n'),
  };
}

const clock = (at: number) => israelDate(at, t('locale'), { hour: '2-digit', minute: '2-digit' });

/** Text from the site must not reorder the words around it. */
export const isolate = (text: string) => `\u2068${text}\u2069`;

function examReminder(exam: Exam, readAt: number, now: number): Reminder {
  const locale = t('locale');
  const { day, date } = dayWords(exam.start, now, locale);
  const { course, type, sitting, room } = exam;
  const time = exam.timed ? `${t('examTime')} ${clock(exam.start)}` : t('examCalNoHour');
  const where = knownRoom(room) ? `${t('nextWhere')} ${isolate(room)}` : t('examNoRoom');
  const name = [
    course && isolate(course),
    type && isolate(type),
    sitting && `${t('nextSitting')} ${isolate(sitting)}`,
  ];
  return {
    key: `exam:${exam.start}:${course}|${type}|${sitting}`,
    title: `${t('examReminder')} ${day} · ${date}`,
    // The age comes before the room, so it is not the line that gets cut off.
    message: [
      name.filter(Boolean).join(' · '),
      `${t('examAsOf')} ${israelDate(readAt, locale, { dateStyle: 'medium' })}. ${t('examMayChange')}`,
      `${time} · ${where}`,
    ].join('\n'),
  };
}

/** From the saved exam plan, with or without Moodle. */
async function exams(now: number, until: number): Promise<Reminder[]> {
  if (!(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) return [];
  const saved = (await browser.storage.local.get('exams')).exams as Saved<Exam> | undefined;
  return (saved?.items ?? [])
    .filter(
      // Without a time, `start` is midnight: count from 09:00 instead.
      // shortcut: its key holds midnight, so choosing fewer days within those 9 hours skips the
      // second reminder; put the 09:00 in the key if anyone misses it.
      (e) => e.start > now && e.start + (e.timed ? 0 : 9 * HOUR) <= until,
    )
    .map((e) => examReminder(e, saved!.readAt, now));
}

/** The last day to appeal a test that has a grade or files. */
async function appeals(now: number, until: number): Promise<Reminder[]> {
  if (!(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) return [];
  const saved = (await browser.storage.local.get('tests')).tests as TestsData | undefined;
  const locale = t('locale');
  return (saved?.tests ?? []).flatMap((test) => {
    const { grade, notebook, solution, sitting } = test;
    const date = appealDate(test.appealBy);
    if (date === undefined || !(isOfficial(grade) || notebook || solution)) return [];
    // The day counts until its end, which is the next midnight in Israel.
    const next = new Date((israelDay(date) + 1) * 24 * HOUR);
    const end = israelTime(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())!;
    if (end <= now || end > until) return [];
    const words = dayWords(date, now, locale);
    const name = [
      test.course && isolate(bare(test.course)),
      test.name && isolate(test.name),
      sitting && `${t('nextSitting')} ${isolate(sitting)}`,
    ];
    return {
      key: `appeal:${end}:${test.key}`,
      title: `${t('appealReminder')} ${words.day} · ${words.date}`,
      message: [
        name.filter(Boolean).join(' · '),
        `${t('examAsOf')} ${israelDate(saved!.readAt, locale, { dateStyle: 'medium' })}. ${t('appealMayChange')}`,
      ].join('\n'),
    };
  });
}

/** Throws the first failure, after trying every reminder. */
async function sendReminders(due: Reminder[], now: number, until: number) {
  const { reminded } = await browser.storage.local.get('reminded');
  // Forget deadlines that are past, or out of range since fewer days were chosen: those are
  // announced again when they come closer. Go by the deadline in the key (second in every kind),
  // not by `due`: after a failed read, everything would be announced again.
  const sent = ((reminded ?? []) as string[]).filter((key) => {
    const at = Number(key.split(':')[1]);
    return at > now && at <= until;
  });
  const failures: unknown[] = [];
  for (const { key, title, message } of due) {
    if (sent.includes(key)) continue;
    try {
      await browser.notifications.create(key, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title,
        message,
      });
      sent.push(key);
    } catch (error) {
      failures.push(error);
    }
  }
  await browser.storage.local.set({ reminded: sent });
  if (failures.length) throw failures[0];
}

let queue: Promise<unknown> = Promise.resolve();

/** One run at a time: each writes `reminded`, so two together would announce twice. */
export function updateAlerts() {
  const run = queue.then(runAlerts);
  queue = run.catch(() => {});
  return run;
}

/** Works from saved data, so the badge and reminders stay right while logged out. */
async function runAlerts() {
  const now = Date.now();
  const until = now + (await reminderDays()) * 24 * HOUR;
  const kinds = await Promise.allSettled([
    homework(now, until),
    exams(now, until),
    appeals(now, until),
  ]);
  if (await remindersEnabled()) {
    await sendReminders(
      kinds.flatMap((kind) => (kind.status === 'fulfilled' ? kind.value : [])),
      now,
      until,
    );
  }
  const failed = kinds.find((kind) => kind.status === 'rejected');
  if (failed) throw failed.reason;
}

/** The Moodle course of an exam, grade or appeal notification, when it is certain. */
async function courseOf(key: string) {
  const [kind, id, ...rest] = key.split(':');
  // Of new grades, the key ends with their course when they are all of one.
  if (kind === 'grades') return rest[0] === undefined ? undefined : Number(rest[0]);
  if (id === undefined) return;
  const name = rest.join(':');
  const title =
    kind === 'exam'
      ? name.split('|')[0]
      : ((await browser.storage.local.get('tests')).tests as TestsData | undefined)?.tests.find(
          (test) => test.key === name,
        )?.course;
  const baseUrl = await getBaseUrl();
  const tracker = title && baseUrl ? await readTracker(baseUrl) : undefined;
  return tracker && findCourse(title!, tracker.courses, await knownCourses())?.id;
}

export async function openReminder(key: string) {
  let url: string;
  // These come first: they need no Moodle address.
  const view = /^(exam|grades|appeal):/.exec(key)?.[1];
  if (view) {
    const filter = view === 'exam' ? 'exams' : 'grades';
    // The tab opens also when the course cannot be looked up.
    const course = await courseOf(key).catch(() => undefined);
    url = `${browser.runtime.getURL('/dashboard.html')}#tests/${filter}${course === undefined ? '' : `/${course}`}`;
  } else if (key.startsWith('own:')) {
    const baseUrl = await getBaseUrl();
    const id = Number(key.split(':')[2]);
    const task = baseUrl ? (await readOwn(baseUrl)).find((own) => own.id === id) : undefined;
    url = `${browser.runtime.getURL('/dashboard.html')}${ownHash(task)}`;
  } else {
    const baseUrl = await getBaseUrl();
    if (!baseUrl) return;
    const item = (await readCache(baseUrl))?.items.find((i) => String(i.id) === key.split(':')[0]);
    url = item?.url ?? `${baseUrl}/my/`;
  }
  await browser.tabs.create({ url });
  await browser.notifications.clear(key);
}
