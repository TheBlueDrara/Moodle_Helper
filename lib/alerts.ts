import { dayWords, israelDate } from './israelTime';
import { groupHomework, relativeTime, type Item } from './moodle/items';
import { t } from './page';
import { readCache } from './moodle/refresh';
import { getBaseUrl, hasAccess, remindersEnabled } from './settings';
import { knownRoom, type Exam, type Saved } from './yedion/schedule';
import { YEDION_ORIGIN } from './yedion/yedion';

const HOUR = 3_600_000;
const BADGE_WINDOW = 48 * HOUR;
const REMINDER_WINDOW = 72 * HOUR;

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
async function homework(now: number): Promise<Reminder[]> {
  const baseUrl = await getBaseUrl();
  const cache = baseUrl && (await hasAccess(baseUrl)) ? await readCache(baseUrl) : undefined;
  const items = cache?.items ?? [];
  const { text, color } = badgeFor(items, now);
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeText({ text });
  return items
    .filter((i) => i.kind === 'homework' && i.at > now && i.at <= now + REMINDER_WINDOW)
    .map((item) => ({
      key: `${item.id}:${item.at}`,
      title: `${t('reminderTitle')} ${relativeTime(item.at, now, t('locale'))}`,
      message: `${item.title}\n${item.course.name}`,
    }));
}

/** Text from the site must not reorder the words around it. */
export const isolate = (text: string) => `\u2068${text}\u2069`;

function examReminder(exam: Exam, readAt: number, now: number): Reminder {
  const locale = t('locale');
  const { day, date } = dayWords(exam.start, now, locale);
  const { course, type, sitting, room } = exam;
  const time = exam.timed
    ? israelDate(exam.start, locale, { hour: '2-digit', minute: '2-digit' })
    : t('examNotSet');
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
      `${t('examTime')} ${time} · ${where}`,
    ].join('\n'),
  };
}

/** From the saved exam plan, with or without Moodle. */
async function exams(now: number): Promise<Reminder[]> {
  if (!(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) return [];
  const saved = (await browser.storage.local.get('exams')).exams as Saved<Exam> | undefined;
  return (saved?.items ?? [])
    .filter(
      // Without a time, `start` is midnight: count from 09:00 instead.
      (e) => e.start > now && e.start + (e.timed ? 0 : 9 * HOUR) <= now + REMINDER_WINDOW,
    )
    .map((e) => examReminder(e, saved!.readAt, now));
}

/** Throws the first failure, after trying every reminder. */
async function sendReminders(due: Reminder[], now: number) {
  const { reminded } = await browser.storage.local.get('reminded');
  // Forget past deadlines so the list stays short. Both kinds of key have it second.
  const sent = ((reminded ?? []) as string[]).filter((key) => Number(key.split(':')[1]) > now);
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

/** Works from saved data, so the badge and reminders stay right while logged out. */
export async function updateAlerts() {
  const now = Date.now();
  const kinds = await Promise.allSettled([homework(now), exams(now)]);
  if (await remindersEnabled()) {
    await sendReminders(
      kinds.flatMap((kind) => (kind.status === 'fulfilled' ? kind.value : [])),
      now,
    );
  }
  const failed = kinds.find((kind) => kind.status === 'rejected');
  if (failed) throw failed.reason;
}

export async function openReminder(key: string) {
  let url: string;
  // Exams come first: they need no Moodle address.
  if (key.startsWith('exam:')) url = `${browser.runtime.getURL('/dashboard.html')}#next`;
  else if (key.startsWith('grades:')) url = `${browser.runtime.getURL('/dashboard.html')}#new`;
  else {
    const baseUrl = await getBaseUrl();
    if (!baseUrl) return;
    const item = (await readCache(baseUrl))?.items.find((i) => String(i.id) === key.split(':')[0]);
    url = item?.url ?? `${baseUrl}/my/`;
  }
  await browser.tabs.create({ url });
  await browser.notifications.clear(key);
}
