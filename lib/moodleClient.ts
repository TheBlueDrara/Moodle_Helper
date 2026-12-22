import { z } from 'zod';

export type MoodleErrorCode = 'NOT_LOGGED_IN' | 'NO_PERMISSION' | 'NETWORK' | 'UNEXPECTED_SHAPE';

export class MoodleError extends Error {
  constructor(readonly code: MoodleErrorCode) {
    super(code);
  }
}

const DAY = 86_400;
const PAGE_SIZE = 50; // Moodle's maximum
const MAX_PAGES = 20;

const envelopeSchema = z.tuple([
  z.union([
    z.object({ error: z.literal(false), data: z.unknown() }),
    z.object({ error: z.literal(true), exception: z.object({ errorcode: z.string() }) }),
  ]),
]);

const eventsSchema = z.object({
  events: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      activityname: z.string().nullish(),
      modulename: z.string().nullish(),
      timesort: z.number(),
      timeduration: z.number(),
      url: z.string(),
      course: z.object({ id: z.number(), fullname: z.string() }),
      action: z.object({ actionable: z.boolean() }).nullish(),
    }),
  ),
  lastid: z.number().nullable(),
});

export type MoodleEvent = z.infer<typeof eventsSchema>['events'][number];

async function request(url: string, init?: RequestInit): Promise<string> {
  let response: Response;
  let text: string;
  try {
    // When logged out, Moodle redirects to the college login. Following that would fail like a
    // network error, so stop at the redirect and report it for what it is.
    response = await fetch(url, {
      credentials: 'include',
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      ...init,
    });
    text = await response.text();
  } catch {
    throw new MoodleError('NETWORK');
  }
  if (response.type === 'opaqueredirect') throw new MoodleError('NOT_LOGGED_IN');
  if (!response.ok) throw new MoodleError('NETWORK');
  return text;
}

async function getSesskey(baseUrl: string): Promise<string> {
  const { session } = await browser.storage.session.get('session');
  const cached = session as { baseUrl: string; sesskey: string } | undefined;
  if (cached?.baseUrl === baseUrl) return cached.sesskey;

  const html = await request(`${baseUrl}/my/`);
  // Guests get a sesskey too, but their user ID is 0.
  if (!/"userId":"?[1-9]/.test(html)) throw new MoodleError('NOT_LOGGED_IN');
  const sesskey = /"sesskey":"([A-Za-z0-9]+)"/.exec(html)?.[1];
  if (!sesskey) throw new MoodleError('UNEXPECTED_SHAPE');
  await browser.storage.session.set({ session: { baseUrl, sesskey } });
  return sesskey;
}

export async function call(
  baseUrl: string,
  methodname: string,
  args: object,
  retry = true,
): Promise<unknown> {
  const sesskey = await getSesskey(baseUrl);
  const text = await request(
    `${baseUrl}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ index: 0, methodname, args }]),
    },
  );
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new MoodleError('UNEXPECTED_SHAPE');
  }
  const [result] = parse(envelopeSchema, json);
  if (!result.error) return result.data;

  const { errorcode } = result.exception;
  if (errorcode !== 'invalidsesskey' && errorcode !== 'servicerequireslogin') {
    throw new MoodleError('UNEXPECTED_SHAPE');
  }
  // The cached key belongs to an older session. The user may have logged in again since.
  await browser.storage.session.remove('session');
  if (retry) return call(baseUrl, methodname, args, false);
  throw new MoodleError('NOT_LOGGED_IN');
}

/** Everything on the Moodle timeline from 60 days ago to 60 days ahead. */
export async function getTimelineEvents(baseUrl: string, now: number): Promise<MoodleEvent[]> {
  const seconds = Math.floor(now / 1000);
  const all: MoodleEvent[] = [];
  let after = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await call(baseUrl, 'core_calendar_get_action_events_by_timesort', {
      timesortfrom: seconds - 60 * DAY,
      timesortto: seconds + 60 * DAY,
      aftereventid: after,
      limitnum: PAGE_SIZE,
      limittononsuspendedevents: true,
    });
    const { events, lastid } = parse(eventsSchema, data);
    all.push(...events);
    if (events.length < PAGE_SIZE || lastid === null) break;
    after = lastid;
  }
  return all;
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new MoodleError('UNEXPECTED_SHAPE');
  return result.data;
}
