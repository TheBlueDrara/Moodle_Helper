import { assignSlots, readCourseColors } from '../courseColor';
import { plainText, toItem, type Item } from './items';
import {
  getCourses,
  getTimelineEvents,
  getUnreadMessages,
  getUnreadNotifications,
  MoodleError,
  type MoodleErrorCode,
} from './moodleClient';
import { getBaseUrl, hasAccess } from '../settings';

export interface Cache {
  baseUrl: string;
  items: Item[];
  fetchedAt: number;
  /** Extras: missing when Moodle did not return them. */
  courses?: { id: number; name: string }[];
  unreadMessages?: number;
  unreadNotifications?: number;
}

export type RefreshResult = { ok: true; cache: Cache } | { ok: false; error: MoodleErrorCode };

export async function readCache(baseUrl: string): Promise<Cache | undefined> {
  const { cache } = await browser.storage.local.get('cache');
  const stored = cache as Cache | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

/** Runs `load` against the configured site, turning Moodle failures into a result. */
export async function withMoodle<T>(
  load: (baseUrl: string) => Promise<T>,
): Promise<T | { ok: false; error: MoodleErrorCode }> {
  try {
    const baseUrl = await getBaseUrl();
    if (!baseUrl || !(await hasAccess(baseUrl))) throw new MoodleError('NO_PERMISSION');
    return await load(baseUrl);
  } catch (error) {
    if (error instanceof MoodleError) return { ok: false, error: error.code };
    throw error;
  }
}

export function refresh(): Promise<RefreshResult> {
  return withMoodle(async (baseUrl) => {
    const now = Date.now();
    const events = await getTimelineEvents(baseUrl, now);
    // The homework list must not fail because of an extra. These run after it, so they share its
    // session instead of each loading the dashboard page.
    const optional = <T>(promise: Promise<T>) =>
      promise.catch((error) => {
        console.warn('Optional Moodle call failed', error);
        return undefined;
      });
    const [courses, unreadMessages, unreadNotifications] = await Promise.all([
      optional(getCourses(baseUrl)),
      optional(getUnreadMessages(baseUrl)),
      optional(getUnreadNotifications(baseUrl)),
    ]);
    const cache: Cache = {
      baseUrl,
      items: events.map((e) => toItem(e, baseUrl)),
      fetchedAt: now,
      courses:
        courses?.map((c) => ({ id: c.id, name: plainText(c.fullname) })) ??
        (await readCache(baseUrl))?.courses,
      unreadMessages,
      unreadNotifications,
    };
    // Only from a fresh list: a failed call must never free a course's colour.
    const colors = courses && {
      courseColors: {
        baseUrl,
        slots: assignSlots(await readCourseColors(baseUrl), cache.courses!),
      },
    };
    await browser.storage.local.set({ cache, ...colors });
    return { ok: true, cache };
  });
}
