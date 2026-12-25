import { z } from 'zod';
import { plainText } from './items';

// Zod would try to build code from text, which Chrome refuses and reports as an error.
z.config({ jitless: true });

export type MoodleErrorCode = 'NOT_LOGGED_IN' | 'NO_PERMISSION' | 'NETWORK' | 'UNEXPECTED_SHAPE';

export class MoodleError extends Error {
  constructor(readonly code: MoodleErrorCode) {
    super(code);
  }
}

const DAY = 86_400;
/** How far back and ahead the homework list looks. */
export const TIMELINE_DAYS = 60;
const PAGE_SIZE = 50; // Moodle's maximum
export const MAX_PAGES = 20;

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
      // Moodle's site and user events can lack these three: one must not fail the whole list.
      timeduration: z.number().nullish(),
      url: z.string().nullish(),
      course: z.object({ id: z.number(), fullname: z.string() }).nullish(),
      action: z.object({ actionable: z.boolean() }).nullish(),
    }),
  ),
  lastid: z.number().nullable(),
});

export type MoodleEvent = z.infer<typeof eventsSchema>['events'][number];

export async function request(url: string, init?: RequestInit): Promise<string> {
  let response: Response;
  let text: string;
  try {
    // When logged out, Moodle redirects to the college login. Following that would fail like a
    // network error, so stop at the redirect and report it for what it is.
    response = await fetch(url, {
      credentials: 'include',
      redirect: 'manual',
      // Without it Chrome keeps the connection of a redirect that is not followed, even after an
      // abort, and after six of them every request to Moodle hangs.
      keepalive: true,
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

interface Session {
  baseUrl: string;
  sesskey: string;
  userId: number;
}

async function getSession(baseUrl: string): Promise<Session> {
  const { session } = await browser.storage.session.get('session');
  const cached = session as Session | undefined;
  if (cached?.baseUrl === baseUrl && cached.userId) return cached;

  const html = await request(`${baseUrl}/my/`);
  // Guests get a sesskey too, but their user ID is 0.
  const userId = Number(/"userId":"?(\d+)/.exec(html)?.[1]);
  if (!userId) throw new MoodleError('NOT_LOGGED_IN');
  const sesskey = /"sesskey":"([A-Za-z0-9]+)"/.exec(html)?.[1];
  if (!sesskey) throw new MoodleError('UNEXPECTED_SHAPE');
  const fresh: Session = { baseUrl, sesskey, userId };
  await browser.storage.session.set({ session: fresh });
  return fresh;
}

export async function call(
  baseUrl: string,
  methodname: string,
  args: object,
  retry = true,
): Promise<unknown> {
  const { sesskey } = await getSession(baseUrl);
  // nosessionupdate: background refreshes must not keep the login alive past Moodle's own timeout.
  const text = await request(
    `${baseUrl}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}&nosessionupdate=true`,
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
      timesortfrom: seconds - TIMELINE_DAYS * DAY,
      timesortto: seconds + TIMELINE_DAYS * DAY,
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

const coursesSchema = z.object({
  courses: z.array(z.object({ id: z.number(), fullname: z.string() })),
});

export async function getCourses(baseUrl: string) {
  const data = await call(baseUrl, 'core_course_get_enrolled_courses_by_timeline_classification', {
    classification: 'inprogress',
    limit: 0,
    offset: 0,
    sort: 'fullname',
  });
  return parse(coursesSchema, data).courses;
}

export async function getUnreadMessages(baseUrl: string): Promise<number> {
  const data = await call(baseUrl, 'core_message_get_unread_conversations_count', { useridto: 0 });
  return parse(z.number(), data);
}

export async function getUnreadNotifications(baseUrl: string): Promise<number> {
  // Unlike the messages call, this one rejects 0 as "the current user".
  const { userId } = await getSession(baseUrl);
  const data = await call(baseUrl, 'message_popup_get_unread_popup_notification_count', {
    useridto: userId,
  });
  return parse(z.number(), data);
}

const overviewSchema = z.object({
  activities: z.array(
    z.object({
      name: z.string(),
      cmid: z.number(),
      url: z.string().nullish(),
      items: z.array(
        z.object({ key: z.string(), name: z.string(), contentjson: z.string().nullish() }),
      ),
    }),
  ),
});

export type OverviewActivity = z.infer<typeof overviewSchema>['activities'][number];

/** The table on a course's "Activities" page for one activity type. */
export async function getOverview(
  baseUrl: string,
  courseId: number,
  modname: 'assign' | 'quiz' | 'forum',
) {
  const data = await call(baseUrl, 'core_courseformat_get_overview_information', {
    courseid: courseId,
    modname,
  });
  return parse(overviewSchema, data).activities;
}

/**
 * The maximum grade, which only the activity's own page shows. `grade` must be a plain number.
 * Opening a page can mark an activity as done, so the caller decides which ones are safe.
 */
export async function getMaxGrade(
  baseUrl: string,
  modname: 'assign' | 'quiz',
  cmid: number,
  grade: string,
): Promise<string | null> {
  const html = await request(`${baseUrl}/mod/${modname}/view.php?id=${cmid}`);
  const own = `(?<![\\d.,])${grade.replace('.', '\\.')}`;
  const max = '(\\d+(?:[.,]\\d+)?)';
  // Only non-breaking spaces on assignments: teacher feedback can contain "8 / 10" or dates.
  const space = '(?:&nbsp;|\\u00a0)';
  const pattern =
    modname === 'assign'
      ? `${own}${space}/${space}${max}`
      : `<h3[^>]*>(?:(?!</h3>)[\\s\\S])*?${own}\\s*/\\s*${max}`;
  return new RegExp(pattern).exec(html)?.[1] ?? null;
}

const updatesSchema = z.object({
  instances: z.array(
    z.object({
      contextlevel: z.string(),
      id: z.number(),
      updates: z.array(
        z.object({
          name: z.string(),
          timeupdated: z.number().nullish(),
          itemids: z.array(z.number()).nullish(),
        }),
      ),
    }),
  ),
});

/** What changed in a course's activities since `since` (ms). */
export async function getUpdatesSince(baseUrl: string, courseId: number, since: number) {
  const data = await call(baseUrl, 'core_course_get_updates_since', {
    courseid: courseId,
    since: Math.floor(since / 1000),
    filter: [],
  });
  return parse(updatesSchema, data).instances;
}

// The extras are only for search: a surprise in one must not break "What's new".
const extra = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const stateSchema = z.object({
  section: extra(z.array(z.object({ id: z.string(), title: extra(z.string()) }))),
  cm: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      url: z.string().nullish(),
      module: extra(z.string()),
      sectionid: extra(z.string()),
      uservisible: extra(z.boolean()),
      /** Only items with a completion setting have it. */
      completionstate: z.unknown().optional(),
    }),
  ),
});

/** The course's sections and activities that this user can see. Moodle sends them as a JSON string. */
export async function getCourseState(baseUrl: string, courseId: number) {
  const data = await call(baseUrl, 'core_courseformat_get_state', { courseid: courseId });
  let json: unknown;
  try {
    json = JSON.parse(parse(z.string(), data));
  } catch {
    throw new MoodleError('UNEXPECTED_SHAPE');
  }
  return parse(stateSchema, json);
}

export interface Post {
  /** Discussion ID. */
  id: number;
  title: string;
  /** Created (ms). */
  at?: number;
}

/** Colman's Moodle writes some attributes in single quotes and others in double quotes. */
function attribute(tag: string | undefined, name: string): string | undefined {
  return new RegExp(`\\s${name}=(["'])(.*?)\\1`, 's').exec(tag ?? '')?.[2];
}

export interface ContactForm {
  action: string;
  code: string;
}

/**
 * The course page's "פניה למרצה" form. The code can hold a personal ID number: pass it straight on,
 * and never store it, log it or put it in an error or an address.
 */
export async function getContactForm(
  baseUrl: string,
  courseId: number,
): Promise<ContactForm | undefined> {
  const html = await request(`${baseUrl}/course/view.php?id=${courseId}`);
  for (const [form, tag] of html.matchAll(/(<form\b[^>]*>)[\s\S]*?<\/form>/g)) {
    const action = attribute(tag, 'action');
    if (!action?.startsWith('https://wwwi.colman.ac.il/yedion/')) continue;
    const inputs = form.match(/<input\b[^>]*>/g) ?? [];
    const value = (name: string) =>
      attribute(
        inputs.find((input) => attribute(input, 'name') === name),
        'value',
      );
    const code = value('CourseCode');
    if (value('WhatToDo') === 'SendMailToTeacher' && code && /^[0-9A-Za-z-]+$/.test(code)) {
      return { action, code };
    }
  }
}

const GRADE_TITLE = /ציו[ןנ]|\bgrades?\b/i;
// "עם ציון" is part of an exercise's name ("exercise with a grade"), not published grades.
export const isGradeTitle = (title: string) => GRADE_TITLE.test(title.replaceAll('עם ציון', ''));

/**
 * The posts of a forum, read from the forum's list page only. Lecturers post all students' grades
 * inside posts, so never request the post itself (discuss.php), and take nothing but ID, title and
 * creation time. Undefined: the list could not be read.
 * shortcut: the first list page only (100 posts by default), add paging if older posts matter.
 */
export async function getForumPosts(baseUrl: string, cmid: number): Promise<Post[] | undefined> {
  const html = await request(`${baseUrl}/mod/forum/view.php?id=${cmid}`);
  const body = /<body\b[^>]*>/.exec(html)?.[0];
  if (attribute(body, 'id') !== 'page-mod-forum-view') return undefined;
  const rows = html.split(/<tr\b(?=[^>]*\sdata-region=["']discussion-list-item["'])/).slice(1);
  const posts = rows.flatMap((part) => {
    const row = part.split('</tr>')[0]!;
    const id = attribute(/^[^>]*>/.exec(row)?.[0], 'data-discussionid');
    if (!id || !/^\d+$/.test(id)) return [];
    // The link to the post itself: other links of the row add more to the address.
    const link = row
      .match(/<a\b[^>]*>/g)
      ?.find((a) => attribute(a, 'href')?.endsWith(`discuss.php?d=${id}`));
    const title = plainText(attribute(link, 'title') ?? '');
    if (!title) return [];
    const time = row
      .match(/<time\b[^>]*>/g)
      ?.find((tag) => attribute(tag, 'id')?.endsWith(`created-${id}`));
    const seconds = Number(attribute(time, 'data-timestamp'));
    return [{ id: Number(id), title, at: seconds ? seconds * 1000 : undefined }];
  });
  // Links to messages and no readable row: the markup changed. That is not an empty board.
  if (!posts.length && (rows.length || /discuss\.php\?d=\d/.test(html))) return undefined;
  return posts;
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new MoodleError('UNEXPECTED_SHAPE');
  return result.data;
}
