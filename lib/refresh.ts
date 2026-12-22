import { toItem, type Item } from './items';
import { getTimelineEvents, MoodleError, type MoodleErrorCode } from './moodleClient';
import { getBaseUrl, hasAccess } from './settings';

export interface Cache {
  baseUrl: string;
  items: Item[];
  fetchedAt: number;
}

export type RefreshResult = { ok: true; cache: Cache } | { ok: false; error: MoodleErrorCode };

export async function readCache(baseUrl: string): Promise<Cache | undefined> {
  const { cache } = await browser.storage.local.get('cache');
  const stored = cache as Cache | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

export async function refresh(): Promise<RefreshResult> {
  try {
    const baseUrl = await getBaseUrl();
    if (!baseUrl || !(await hasAccess(baseUrl))) throw new MoodleError('NO_PERMISSION');
    const now = Date.now();
    const events = await getTimelineEvents(baseUrl, now);
    const cache = { baseUrl, items: events.map((e) => toItem(e, baseUrl)), fetchedAt: now };
    await browser.storage.local.set({ cache });
    return { ok: true, cache };
  } catch (error) {
    if (error instanceof MoodleError) return { ok: false, error: error.code };
    throw error;
  }
}
