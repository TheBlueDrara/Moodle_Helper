import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getTimelineEvents } from '../../lib/moodleClient';
import { readCache, refresh } from '../../lib/refresh';
import loggedOut from '../fixtures/error-servicerequireslogin.json';
import badKey from '../fixtures/error-invalidsesskey.json';
import empty from '../fixtures/timesort-empty.json';
import timeline from '../fixtures/timesort-60d.json';

const BASE = 'https://moodle.example.ac.il';
const page = (key: string, user = 7) =>
  new Response(`<script>M.cfg = {"sesskey":"${key}","userId":${user}};</script>`);
const json = (value: unknown) => new Response(JSON.stringify(value));
const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([url]) => String(url));

beforeEach(async () => {
  fakeBrowser.reset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(true) });
  await browser.storage.local.set({ baseUrl: BASE });
});

test('refresh fetches, cleans and caches the timeline without raw Moodle data', async () => {
  fetchMock.mockResolvedValueOnce(page('abc')).mockResolvedValueOnce(json(timeline));
  const result = await refresh();
  expect(result.ok && result.cache.items).toHaveLength(10);
  const cache = await readCache(BASE);
  expect(cache?.items[0]?.title).toBe('מטלה 1: "כותרת לדוגמה"');
  expect(JSON.stringify(cache)).not.toMatch(/sesskey/i);
  expect(await readCache('https://other.example.com')).toBeUndefined();
});

test('a stale sesskey is replaced and the call retried once', async () => {
  await browser.storage.session.set({ session: { baseUrl: BASE, sesskey: 'old' } });
  fetchMock
    .mockResolvedValueOnce(json(badKey))
    .mockResolvedValueOnce(page('new'))
    .mockResolvedValueOnce(json(empty));
  expect((await refresh()).ok).toBe(true);
  expect(urls()[0]).toContain('sesskey=old');
  expect(urls()[2]).toContain('sesskey=new');
});

test('gives up after one retry', async () => {
  fetchMock.mockImplementation(async (url) =>
    String(url).endsWith('/my/') ? page('abc') : json(loggedOut),
  );
  expect(await refresh()).toEqual({ ok: false, error: 'NOT_LOGGED_IN' });
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

test.each([
  [
    'login redirect',
    () => ({ type: 'opaqueredirect', ok: false, text: async (): Promise<string> => '' }),
    'NOT_LOGGED_IN',
  ],
  ['guest page', () => page('abc', 0), 'NOT_LOGGED_IN'],
  ['server error', () => new Response('', { status: 503 }), 'NETWORK'],
])('%s gives a clear error and keeps the cache', async (_name, response, error) => {
  const cache = { baseUrl: BASE, items: [], fetchedAt: 1 };
  await browser.storage.local.set({ cache });
  fetchMock.mockResolvedValue(response() as Response);
  expect(await refresh()).toEqual({ ok: false, error });
  expect(await readCache(BASE)).toEqual(cache);
});

test('offline and unknown responses are told apart', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await refresh()).toEqual({ ok: false, error: 'NETWORK' });
  fetchMock
    .mockResolvedValueOnce(page('abc'))
    .mockResolvedValueOnce(json([{ error: false, data: {} }]));
  expect(await refresh()).toEqual({ ok: false, error: 'UNEXPECTED_SHAPE' });
});

test('does not contact Moodle without site access', async () => {
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(false) });
  expect(await refresh()).toEqual({ ok: false, error: 'NO_PERMISSION' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('follows pages until one is not full', async () => {
  const event = timeline[0]!.data.events[0]!;
  const events = Array.from({ length: 50 }, (_, i) => ({ ...event, id: i + 1 }));
  fetchMock
    .mockResolvedValueOnce(page('abc'))
    .mockResolvedValueOnce(json([{ error: false, data: { events, lastid: 50 } }]))
    .mockResolvedValueOnce(
      json([{ error: false, data: { events: [{ ...event, id: 51 }], lastid: 51 } }]),
    );
  expect(await getTimelineEvents(BASE, Date.now())).toHaveLength(51);
  const body = JSON.parse(String(fetchMock.mock.calls[2]![1]!.body));
  expect(body[0].args.aftereventid).toBe(50);
});
