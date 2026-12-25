/**
 * The course recordings list of Moodle ("הקלטות הקורס"). The video pages are only linked to, never
 * opened, and the owner column is never read.
 */
import { israelDay, israelTime } from '../israelTime';
import { call, MAX_PAGES, MoodleError, request } from './moodleClient';

export type View = 'shared' | 'active';

export interface Video {
  name: string;
  /** The lesson's day, from the name (noon in Israel). */
  day?: number;
  view?: View;
  group: string;
  /** Seconds. */
  length?: number;
  /** When it was uploaded. */
  created?: number;
  url?: string;
}

/** One row of the screen: a lesson with its one or two views. */
export interface Recording {
  name: string;
  day?: number;
  /** For the order and the days filter: the lesson's day, or else the upload. */
  at?: number;
  group: string;
  length?: number;
  links: { view?: View; url?: string }[];
}

export const listUrl = (baseUrl: string, courseId: number, page = 0) =>
  `${baseUrl}/blocks/video/videoslist.php?courseid=${courseId}&page=${page}`;

const DATE = /\((\d{1,2})-(\d{1,2})-(\d{4})\)/;
/** The columns that are read, by the name Moodle sorts them by: a moved column must not pass. */
const COLUMNS = { c1: 'name', c2: 'videogroup', c3: 'length', c5: 'timecreated' };

function dayOf(name: string) {
  const [, day, month, year] = DATE.exec(name) ?? [];
  return year ? israelTime(Number(year), Number(month), Number(day), 12) : undefined;
}

function seconds(text: string) {
  const [, h = 0, m, s] = /^(?:(\d+):)?(\d+):(\d\d)$/.exec(text) ?? [];
  return s ? Number(h) * 3600 + Number(m) * 60 + Number(s) : undefined;
}

function createdAt(text: string) {
  const [, d, mo, y, h, mi] = /^(\d\d)-(\d\d)-(\d{4}) (\d\d):(\d\d)/.exec(text) ?? [];
  return y ? israelTime(Number(y), Number(mo), Number(d), Number(h), Number(mi)) : undefined;
}

/** Only the college's own video page, or no link. */
function videoLink(href: string | null | undefined, baseUrl: string) {
  if (!href) return undefined;
  try {
    const { href: url } = new URL(href, `${baseUrl}/blocks/video/videoslist.php`);
    return url.startsWith(`${baseUrl}/blocks/video/viewvideo.php?`) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** One page of the list. Undefined: the page is not as expected, which is never "no videos". */
export function parseList(html: string, baseUrl: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('#videoslist_table');
  const counted = doc.querySelector('.videoscnt');
  const total = /\d+/.exec(counted?.textContent ?? '')?.[0];
  // Moodle keeps a search for the whole login, over all courses. The "recordings" button of a Zoom
  // activity sets one, so "0 videos" may only mean that the name of another course was not found.
  const filtered =
    !!doc.querySelector('#searchtext')?.getAttribute('value') ||
    !!doc.querySelector('#searchstartdate')?.getAttribute('value') ||
    !!doc.querySelector('#searchownert option[selected]');
  if (!table) {
    // A course without videos has the list's page, a count of zero and no table.
    const own = /^page-blocks?-video-videoslist$/.test(doc.body.id);
    return own && (!counted || total === '0')
      ? { videos: [] as Video[], pages: 1, filtered }
      : undefined;
  }
  const moved = Object.entries(COLUMNS).some(
    ([cell, sort]) => !table.querySelector(`th.${cell} a[data-sortby="${sort}"]`),
  );
  if (moved) return undefined;
  const videos: Video[] = [];
  for (const row of table.querySelectorAll('tbody tr:not(.emptyrow)')) {
    const [link, title, group, length, created] = ['c0', 'c1', 'c2', 'c3', 'c5'].map((c) =>
      row.querySelector(`td.${c}`),
    );
    const name = title?.textContent!.trim();
    if (!link || !name || !group || !length || !created) return undefined;
    videos.push({
      name,
      day: dayOf(name),
      view: /-\s*(shared|active)\s*$/i.exec(name)?.[1]!.toLowerCase() as View | undefined,
      group: group.textContent!.trim(),
      length: seconds(length.textContent!.trim()),
      created: createdAt(created.textContent!.trim()),
      url: videoLink(link.querySelector('a')?.getAttribute('href'), baseUrl),
    });
  }
  // No rows and no count of zero says nothing.
  if (!videos.length && total === undefined) return undefined;
  const last = [...doc.querySelectorAll('.pagination a[href*="page="]')].map((a) =>
    Number(/[?&]page=(\d+)/.exec(a.getAttribute('href')!)?.[1] ?? 0),
  );
  return {
    videos,
    pages: Math.max(0, ...last) + 1,
    total: total === undefined ? undefined : Number(total),
    filtered,
  };
}

/** Pairs the two views of a lesson, and puts the newest first. Needs all the course's pages. */
export function toRecordings(videos: Video[]): Recording[] {
  const groups = new Map<string, Video[]>();
  videos.forEach((video, i) => {
    const { day, view, group, length } = video;
    const key =
      day !== undefined && view && length !== undefined
        ? `${israelDay(day)}|${group}|${length}`
        : `alone ${i}`;
    groups.set(key, [...(groups.get(key) ?? []), video]);
  });
  const one = (parts: Video[]): Recording => {
    const { name, day, created, group, length } = parts[0]!;
    const links = parts
      .map(({ view, url }) => ({ view: day === undefined ? undefined : view, url }))
      .sort((a) => (a.view === 'shared' ? -1 : 1));
    return { name, day, at: day ?? created, group, length, links };
  };
  const date = (r: Recording) => (r.at === undefined ? -Infinity : israelDay(r.at));
  return [...groups.values()]
    .flatMap((parts) =>
      parts.length === 2 && parts[0]!.view !== parts[1]!.view
        ? [one(parts)]
        : parts.map((part) => one([part])),
    )
    .sort((a, b) => date(b) - date(a) || (b.length ?? 0) - (a.length ?? 0));
}

export type Problem = 'failed' | 'loggedOut' | 'changed' | 'partial';

/** All pages of a course, one at a time. `problem`: the list is not the whole one. */
export async function readCourse(
  baseUrl: string,
  courseId: number,
  stopped: () => boolean,
): Promise<{ rows: Recording[]; problem?: Problem }> {
  const videos: Video[] = [];
  let problem: Problem | undefined;
  let total: number | undefined;
  let pages = 1;
  let cleared = false;
  try {
    for (let page = 0; page < pages && !stopped(); page++) {
      if (page === MAX_PAGES) {
        problem = 'partial';
        break;
      }
      const read = parseList(await request(listUrl(baseUrl, courseId, page)), baseUrl);
      // A later page without the table is not "a course without videos".
      if (!read || (page && !read.videos.length)) {
        problem = 'changed';
        break;
      }
      if (read.filtered && !cleared) {
        // What the page itself calls when its search box is emptied. Then from the start.
        await call(baseUrl, 'block_video_search_in_table', {
          tabletype: 'videoslist',
          courseid: String(courseId),
        });
        cleared = true;
        videos.length = 0;
        page = -1;
        continue;
      }
      if (read.filtered) problem = 'partial';
      videos.push(...read.videos);
      total = read.total ?? total;
      pages = Math.max(pages, read.pages);
    }
  } catch (error) {
    const out = error instanceof MoodleError && error.code === 'NOT_LOGGED_IN';
    problem = out ? 'loggedOut' : 'failed';
  }
  if (!problem && total !== undefined && videos.length < total) problem = 'partial';
  return { rows: toRecordings(videos), problem };
}
