import { israelDay } from '../israelTime';
import { t } from '../page';
import type { MoodleEvent } from './moodleClient';

export interface Item {
  id: number;
  kind: 'homework' | 'meeting';
  title: string;
  course: { id: number; name: string };
  /** Deadline, or start time for a meeting (ms). */
  at: number;
  durationMs: number;
  /** Whether Moodle still accepts a submission. */
  actionable: boolean;
  url: string;
  /** The student wrote it (lib/ownTasks.ts): it is not in Moodle. */
  own?: true;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Moodle names are HTML. The service worker has no DOM, so strip tags and decode entities here. */
export function plainText(html: string): string {
  return html
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (match, dec, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? match;
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    })
    .trim();
}

export function safeUrl(url: string, baseUrl: string): string {
  return url.startsWith(`${baseUrl}/`) ? url : `${baseUrl}/my/`;
}

export function toItem(event: MoodleEvent, baseUrl: string): Item {
  return {
    id: event.id,
    kind: event.modulename === 'zoom' ? 'meeting' : 'homework',
    title: plainText(event.activityname || event.name),
    // 0: no course, so nothing may link to it.
    course: event.course
      ? { id: event.course.id, name: plainText(event.course.fullname) }
      : { id: 0, name: t('courseNone') },
    at: event.timesort * 1000,
    durationMs: (event.timeduration ?? 0) * 1000,
    actionable: event.action?.actionable ?? false,
    url: safeUrl(event.url ?? '', baseUrl),
  };
}

/** The kind and the number of a Moodle activity, from its address. */
export const MODULE = /\/mod\/(\w+)\/[^?]*\?(?:.*&)?id=(\d+)/;

/** Moodle may list one activity with two dates: the nearest still ahead stays, else the latest. */
export function oneEach(items: Item[], now: number): Item[] {
  const kept = new Map<string, Item>();
  for (const item of items) {
    const id = MODULE.exec(item.url)?.[2];
    const key = item.kind === 'meeting' || !id ? `event-${item.id}-${item.own}` : `mod-${id}`;
    const other = kept.get(key);
    const better =
      !other ||
      (item.at >= now
        ? other.at < now || item.at < other.at
        : other.at < now && item.at > other.at);
    if (better) kept.set(key, item);
  }
  return [...kept.values()];
}

export type Group = 'overdue' | 'today' | 'week' | 'later' | 'closed';

export function groupHomework(items: Item[], now: number): Record<Group, Item[]> {
  // Calendar days in Israel, like the dashboard, wherever the computer is.
  const days = (at: number) => israelDay(at) - israelDay(now);
  const groups: Record<Group, Item[]> = { overdue: [], today: [], week: [], later: [], closed: [] };
  const homework = oneEach(
    items.filter((i) => i.kind === 'homework'),
    now,
  ).sort((a, b) => a.at - b.at);
  for (const item of homework) {
    if (item.at < now) groups[item.actionable ? 'overdue' : 'closed'].push(item);
    else if (days(item.at) === 0) groups.today.push(item);
    else if (days(item.at) <= 7) groups.week.push(item);
    else groups.later.push(item);
  }
  return groups;
}

/** The meeting happening now, or else the next one. */
export function nextMeeting(items: Item[], now: number): Item | undefined {
  return items
    .filter((i) => i.kind === 'meeting' && i.at + i.durationMs > now)
    .sort((a, b) => a.at - b.at)[0];
}

/** Three days or less: the warning colour, on the dashboard and in the popup. */
export const dueSoon = (due: number, now: number) => Math.trunc((due - now) / 86_400_000) <= 3;

/** "in 6 days", "3 hours ago". Rounds down, so it never overstates the time left. */
export function relativeTime(at: number, now: number, locale: string): string {
  const minutes = Math.trunc((at - now) / 60_000);
  const hours = Math.trunc(minutes / 60);
  const [value, unit]: [number, Intl.RelativeTimeFormatUnit] =
    Math.abs(minutes) < 60
      ? [minutes, 'minute']
      : Math.abs(hours) < 48
        ? [hours, 'hour']
        : [Math.trunc(hours / 24), 'day'];
  // Hebrew ICU data adds the number again after one and two: "בעוד יומיים (2)".
  return new Intl.RelativeTimeFormat(locale).format(value, unit).replace(/ \([12]\)$/, '');
}

const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

/** Lower case, without niqqud and quotes, final letters as ordinary ones. */
export const normalize = (text: string) =>
  text
    .toLowerCase()
    // The maqaf is inside the niqqud range but separates words.
    .replace(/\u05be/g, ' ')
    .replace(/[\p{M}'"׳״‘’“”]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/[ךםןףץ]/g, (letter) => FINALS[letter]!)
    .trim();
