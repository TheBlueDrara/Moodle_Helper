/**
 * Asking a lecturer for office hours: the college's own form, filled in. Nothing here sends it: that
 * takes a press on "שליחה" in the dashboard (Ask.tsx, askNote.ts).
 */
import { knownCourses, shortCourseName } from '../courseName';
import { MoodleError, getContactForm, type ContactForm } from '../moodle/moodleClient';
import { getBaseUrl } from '../settings';
import { YEDION_ORIGIN } from './yedion';

const KEY = 'askPending';
export const ASK_TTL = 15 * 60_000;

/** Always Hebrew: the lecturer reads it. */
export const askText = (course: string) =>
  `שלום רב,
אשמח לקבוע שעת קבלה לתרגול החומר בקורס "${course}".
אשמח לדעת אילו מועדים אפשריים, ולקבל קישור למפגש.
תודה רבה`;

interface Pending {
  /** Of the press on "בקשת שעת קבלה": only that dashboard panel hears that the form is ready. */
  id: string;
  courseId: number;
  courseName: string;
  at: number;
}

/** When "שליחה" was last pressed for each course (ms), by course ID. */
export type Asked = Record<string, number>;

export type AskReply = { form: ContactForm } | { state: 'askLogin' | 'networkError' | 'askManual' };

/**
 * The worker's side of a press. The form's fields are passed through, never kept. Without `id` the
 * form opens empty, for "פניה למרצה".
 */
export async function prepareAsk(
  courseId: number,
  courseName: string,
  id?: string,
): Promise<AskReply> {
  // A newer press replaces the older text, also when it fails.
  await browser.storage.session.remove(KEY);
  let form: ContactForm | undefined;
  try {
    form = await getContactForm((await getBaseUrl())!, courseId);
  } catch (error) {
    const code = error instanceof MoodleError ? error.code : undefined;
    if (code === 'NOT_LOGGED_IN') return { state: 'askLogin' };
    if (code === 'NETWORK') return { state: 'networkError' };
    // The course page may still open for the user, so keep the text ready like without a button.
    console.warn('Could not read the contact form', error);
  }
  if (id) {
    const pending: Pending = { id, courseId, courseName, at: Date.now() };
    await browser.storage.session.set({ [KEY]: pending });
  }
  return form ? { form } : { state: 'askManual' };
}

async function take() {
  const pending = (await browser.storage.session.get(KEY))[KEY] as Pending | undefined;
  if (!pending) return null;
  await browser.storage.session.remove(KEY);
  if (Date.now() - pending.at > ASK_TTL) return null;
  const { id, courseId, courseName } = pending;
  const text = askText(shortCourseName(courseName, await knownCourses()));
  return { id, courseName, text, earlier: (await sentDates())[courseId] };
}

const sentDates = async () => ((await browser.storage.local.get('askSent')).askSent ?? {}) as Asked;

/** Only the date: nothing about the lecturer or the message is ever saved. */
export async function markSent(courseId: number) {
  await browser.storage.local.set({ askSent: { ...(await sentDates()), [courseId]: Date.now() } });
}

let queue: Promise<unknown> = Promise.resolve();

/** Once only: one at a time, so two pages can't both get the text. */
export function takeAsk() {
  const result = queue.then(take);
  queue = result.catch(() => {});
  return result;
}

export type FillResult = 'filled' | 'notEmpty' | 'failed';

/**
 * Runs in the page's own world, where TinyMCE lives, so it must not use anything outside itself.
 * Only ever writes to the message box. With `replace` it writes the text edited in the dashboard,
 * and only over exactly what it put there itself on this page load.
 */
export async function fillEditor(text: string, replace = false): Promise<FillResult> {
  interface Editor {
    initialized?: boolean;
    getContent(options?: { format: 'text' }): string;
    setContent(html: string): void;
    save(): void;
  }
  interface Page {
    tinymce?: { get(id: string): Editor | null | undefined };
    moodleHelperFilled?: string;
  }
  const page = window as Page;
  let editor = page.tinymce?.get('R1C4');
  // The editor can be ready a few seconds after the page. With `replace` it was there already, so
  // another page is given up on at once.
  for (let waited = 0; !replace && !editor?.initialized && waited < 10_000; waited += 200) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    editor = page.tinymce?.get('R1C4');
  }
  if (!editor?.initialized) return 'failed';
  const box = document.querySelector<HTMLTextAreaElement>('textarea#R1C4');
  if (replace) {
    if (!box || editor.getContent() !== page.moodleHelperFilled) return 'failed';
  } else {
    if (
      editor.getContent({ format: 'text' }).trim() ||
      /<(img|table|video|iframe)\b/i.test(editor.getContent())
    )
      return 'notEmpty';
    // Text in the box that the editor hasn't picked up is still the student's.
    if (box?.value.replace(/<[^>]*>|&nbsp;/g, '').trim()) return 'notEmpty';
  }
  const escaped = text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // As typed by hand, where Enter starts a new paragraph.
  editor.setContent(
    escaped
      .split('\n')
      .map((line) => `<p>${line.trim() ? line : '&nbsp;'}</p>`)
      .join(''),
  );
  editor.save();
  page.moodleHelperFilled = editor.getContent();
  if (!replace) return 'filled';
  // Read back, from the paragraphs: the form's maths add-on spoils "&" and "<" in the text format.
  // HTML may fold spaces, but the words and the lines must be the same.
  const same = (lines: (string | null)[]) =>
    lines
      .map((line) => line!.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  const { body } = new DOMParser().parseFromString(page.moodleHelperFilled, 'text/html');
  return same([...body.children].map((p) => p.textContent)) === same(text.split('\n')) &&
    box!.value === page.moodleHelperFilled
    ? 'filled'
    : 'failed';
}

/** What the panel showed of the form. It goes back with "שליחה", to be compared with the form. */
export interface AskShown {
  id: string;
  lecturer: string;
  email: string;
  phones: string[];
}

/** From the form's page to the dashboard. Kept in memory only. */
export type AskReady = AskShown & { result: FillResult; text: string };

export interface AskAnswer {
  id: string;
  result: FillResult;
  courseName: string;
  text: string;
  earlier?: number;
}

/** For the content script on the college's form page. Anyone else gets nothing. */
export async function handOut(
  sender: { url?: string; frameId?: number; tab?: { id?: number } },
  hasBox: boolean,
): Promise<AskAnswer | null> {
  const tabId = sender.tab?.id;
  if (tabId === undefined || !sender.url?.startsWith(YEDION_ORIGIN.slice(0, -1))) return null;
  const pending = await takeAsk();
  if (!pending) return null;
  let result: FillResult = 'failed';
  if (hasBox) {
    try {
      const [injected] = await browser.scripting.executeScript({
        target: { tabId, frameIds: [sender.frameId ?? 0] },
        world: 'MAIN',
        func: fillEditor,
        args: [pending.text],
      });
      result = (injected?.result as FillResult | undefined) ?? 'failed';
    } catch (error) {
      console.warn('Could not fill the message', error);
    }
  }
  return { ...pending, result };
}
