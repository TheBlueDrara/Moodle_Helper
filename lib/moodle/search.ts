import { normalize, plainText, safeUrl } from './items';
import { getCourses, getCourseState, MoodleError, type MoodleErrorCode } from './moodleClient';
import { withMoodle } from './refresh';

export interface SearchItem {
  id: number;
  name: string;
  /** Moodle's module name, such as "resource". */
  module?: string;
  section?: string;
  url: string;
  /** When a load first found it in a course that was listed before (ms). */
  seen?: number;
  /** Opening it may mark it as done in Moodle. */
  tracked?: true;
}

export interface SearchList {
  baseUrl: string;
  /** When it was last loaded (ms). 0: no course could be loaded. */
  at: number;
  /** `name` is Moodle's full one. A failed course keeps its older items. */
  courses: { id: number; name: string; items: SearchItem[]; failed?: true }[];
}

export type SearchResult = { ok: true; list: SearchList } | { ok: false; error: MoodleErrorCode };

export async function readSearchList(baseUrl: string): Promise<SearchList | undefined> {
  const { searchIndex } = await browser.storage.local.get('searchIndex');
  const stored = searchIndex as SearchList | undefined;
  return stored?.baseUrl === baseUrl ? stored : undefined;
}

export const courseUrl = (baseUrl: string, id: number) => `${baseUrl}/course/view.php?id=${id}`;

/**
 * The address Moodle's own course page uses. The plain one can stop at a nearly empty page with one
 * small link, or need a second window that Chrome may block.
 */
export const directUrl = (url: string) =>
  url
    .replace(/\/mod\/(resource|url)\/view\.php\?id=\d+$/, '$&&redirect=1')
    .replace(/\/mod\/lti\/view\.php(?=\?id=\d+$)/, '/mod/lti/launch.php');

export function toSearchItems(
  state: Awaited<ReturnType<typeof getCourseState>>,
  baseUrl: string,
  courseId: number,
): SearchItem[] {
  const sections = new Map(state.section?.map((s) => [s.id, plainText(s.title ?? '')]));
  return state.cm.flatMap((m) =>
    m.module === 'label'
      ? []
      : [
          {
            id: Number(m.id),
            name: plainText(m.name),
            module: m.module,
            section: sections.get(m.sectionid ?? '') || undefined,
            // The course page explains why something is locked.
            url:
              m.url && m.uservisible !== false
                ? safeUrl(m.url, baseUrl)
                : courseUrl(baseUrl, courseId),
            ...(m.completionstate !== undefined && { tracked: true as const }),
          },
        ],
  );
}

/** Keeps each date. Without a good older list of the course, all of it would look new. */
function dated(items: SearchItem[], before?: SearchList['courses'][number]): SearchItem[] {
  const older = new Map(before?.items.map((item) => [item.id, item]));
  const now = before && !before.failed ? Date.now() : undefined;
  return items.map((item) => {
    const was = older.get(item.id);
    const seen = was ? was.seen : now;
    return seen === undefined ? item : { ...item, seen };
  });
}

export function loadSearchList(): Promise<SearchResult> {
  return withMoodle(async (baseUrl) => {
    const old = await readSearchList(baseUrl);
    const courses: SearchList['courses'] = [];
    // One course at a time, to go easy on the college's server.
    for (const { id, fullname } of await getCourses(baseUrl)) {
      const name = plainText(fullname);
      const before = old?.courses.find((c) => c.id === id);
      try {
        const items = toSearchItems(await getCourseState(baseUrl, id), baseUrl, id);
        courses.push({ id, name, items: dated(items, before) });
      } catch (error) {
        if (!(error instanceof MoodleError) || error.code !== 'UNEXPECTED_SHAPE') throw error;
        console.warn('Could not list a course', error);
        courses.push({ id, name, items: before?.items ?? [], failed: true });
      }
    }
    const none = courses.length > 0 && courses.every((c) => c.failed);
    const list = { baseUrl, at: none ? (old?.at ?? 0) : Date.now(), courses };
    await browser.storage.local.set({ searchIndex: list });
    return { ok: true, list };
  });
}

function has(text: string, word: string): boolean {
  // Whole numbers only: "1" is not in "2027".
  if (/^\d+$/.test(word)) return new RegExp(`(?<!\\d)${word}(?!\\d)`).test(text);
  // A Hebrew prefix letter may be missing from the name.
  return (
    text.includes(word) ||
    (word.length >= 4 && /^[הבלמוכש]/.test(word) && text.includes(word.slice(1)))
  );
}

/** מידע-נט screens that only show things, with their menu path. */
export const SCREENS = [
  ['אישורים ומסמכים', 'אישור לימודים', 'פניות ואישורים ← מסמכים - On-Line'],
  ['שעות קבלה מרצים', '', 'כללי ← שעות קבלה מרצים'],
  ['ציון ממוצע', 'ממוצע ציונים', 'ציונים ← ציון ממוצע'],
  ['תוכנית בחינות והגשות', 'מועדי מבחנים', 'בחינות ← תוכנית בחינות והגשות'],
  ['הצגת מחברות - בחינה', 'מחברת, ערעור, ציוני מבחנים', 'בחינות ← הצגת מחברות - בחינה'],
  ['כרטסת כספית', 'שכר לימוד, תשלום', 'שכר לימוד ← כרטסת כספית'],
  ['רשימת ציונים', '', 'ציונים ← רשימת ציונים'],
  ['רשימת מערכת שעות', '', 'מערכת שעות ← רשימת מערכת שעות'],
].map(([name, words, path]) => ({ name: name!, words: words!, path: path! }));

const MAX_SCREENS = 3;
export const MAX_ITEMS = 20;

export interface Hit {
  key: string;
  /** "course", or the item's module. */
  module?: string;
  name: string;
  /** A course result's full name. */
  title?: string;
  url: string;
  course: { id: number; name: string; fullName?: string };
  section?: string;
}

/** `courses`: with the names to show, and Moodle's own in `fullName`. */
export function search(
  query: string,
  baseUrl: string,
  courses: (SearchList['courses'][number] & { fullName?: string })[],
) {
  const clean = normalize(query);
  if (clean.length < 2) return undefined;
  const words = clean.split(' ');
  const all = (text: string) => {
    const hay = normalize(text);
    return words.every((word) => has(hay, word));
  };
  const inName: Hit[] = [];
  const rest: Hit[] = [];
  for (const course of courses) {
    const full = course.fullName ?? course.name;
    const names = `${course.name} ${full}`;
    if (all(names)) {
      // The full name counts as the name, so a lecturer finds the course first.
      const url = courseUrl(baseUrl, course.id);
      const key = `course-${course.id}`;
      inName.push({
        key,
        module: 'course',
        name: course.name,
        title: course.fullName,
        url,
        course,
      });
    }
    for (const { id, name, module, section, url } of course.items) {
      if (!all(`${name} ${section ?? ''} ${names}`)) continue;
      const hit = { key: `item-${id}`, module, name, url: directUrl(url), section, course };
      (all(name) ? inName : rest).push(hit);
    }
  }
  const items = [...inName, ...rest];
  return {
    screens: SCREENS.filter((s) => all(`${s.name} ${s.words}`)).slice(0, MAX_SCREENS),
    items: items.slice(0, MAX_ITEMS),
    capped: items.length > MAX_ITEMS,
  };
}
