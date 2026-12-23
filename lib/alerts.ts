import { groupHomework, relativeTime, type Item } from './moodle/items';
import { t } from './page';
import { readCache } from './moodle/refresh';
import { getBaseUrl, hasAccess, remindersEnabled } from './settings';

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

/** Includes the deadline, so a postponed assignment gets a new reminder. */
const reminderKey = (item: Item) => `${item.id}:${item.at}`;

async function sendReminders(items: Item[], now: number) {
  const { reminded } = await browser.storage.local.get('reminded');
  // Forget past deadlines so the list stays short.
  const sent = ((reminded ?? []) as string[]).filter((key) => Number(key.split(':')[1]) > now);
  for (const item of items) {
    const key = reminderKey(item);
    const due = item.kind === 'homework' && item.at > now && item.at <= now + REMINDER_WINDOW;
    if (!due || sent.includes(key)) continue;
    await browser.notifications.create(key, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title: `${t('reminderTitle')} ${relativeTime(item.at, now, t('locale'))}`,
      message: `${item.title}\n${item.course.name}`,
    });
    sent.push(key);
  }
  await browser.storage.local.set({ reminded: sent });
}

/** Works from saved data, so the badge and reminders stay right while logged out of Moodle. */
export async function updateAlerts() {
  const now = Date.now();
  const baseUrl = await getBaseUrl();
  const cache = baseUrl && (await hasAccess(baseUrl)) ? await readCache(baseUrl) : undefined;
  const items = cache?.items ?? [];
  const { text, color } = badgeFor(items, now);
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeText({ text });
  if (await remindersEnabled()) await sendReminders(items, now);
}

export async function openReminder(key: string) {
  const baseUrl = await getBaseUrl();
  if (!baseUrl) return;
  const item = (await readCache(baseUrl))?.items.find((i) => String(i.id) === key.split(':')[0]);
  await browser.tabs.create({ url: item?.url ?? `${baseUrl}/my/` });
  await browser.notifications.clear(key);
}
