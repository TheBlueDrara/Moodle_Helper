/**
 * Downloads a test's file, or reads the exam plan, the timetable list or the grades list, through a
 * מידע-נט tab: one that already shows the tests, else one opened here and led there.
 */
import { YEDION_LOGIN, YEDION_ORIGIN, type FileKind, type Step } from '../../lib/yedion/yedion';

export type FileState = 'working' | 'login' | 'done' | 'failed' | 'missing';

/** What ends the way: a pressed file, or what became of it. */
type End = { focus: boolean } | 'missing' | 'loaded' | 'unreadable';
/** The content script's answer; false or nothing when it can do nothing. */
type Answer = End | { did: Step } | false | undefined;
export type Tab = { id?: number; windowId: number };

const TICK = 500;
const SILENT = 12_000;
const LIMIT = 120_000;
const WATCH = 10;

export async function show(tab: Tab) {
  await browser.tabs.update(tab.id!, { active: true });
  await browser.windows.update(tab.windowId, { focused: true });
}

/**
 * A download leaves the page as it is. A page left open too long loses its login, and the press then
 * brings another page instead of the file.
 */
async function pageStayed(id: number, signal: AbortSignal) {
  for (let i = 0; i < WATCH && !signal.aborted; i++) {
    await new Promise((resolve) => setTimeout(resolve, TICK));
    if (await browser.tabs.sendMessage(id, 'yedionPressed').catch(() => false)) continue;
    // Closed by the user: nothing to go on with.
    return browser.tabs.get(id).then(
      () => false,
      () => true,
    );
  }
  return true;
}

const send = (id: number, message: object): Promise<Answer> =>
  browser.tabs.sendMessage(id, message).catch(() => undefined);

const open = () => browser.tabs.create({ url: YEDION_LOGIN, active: false });

/**
 * Presses the site's two buttons in a tab opened for it, until an answer ends the way. A silent tab is
 * shown for the login. Undefined when aborted; throws once the tab is closed.
 */
async function lead(
  tab: Tab,
  message: object,
  onLogin: () => void,
  signal: AbortSignal,
): Promise<End | 'failed' | undefined> {
  const start = Date.now();
  let useful = start;
  let steps: Step[] = ['menu', 'run'];
  let login = false;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, TICK));
    if (signal.aborted) return;
    // While the page loads, or on the login site, nothing answers.
    const answer = await send(tab.id!, { ...message, steps });
    if (signal.aborted) return;
    if (answer && typeof answer === 'object' && 'did' in answer) {
      steps = steps.filter((step) => step !== answer.did);
      useful = Date.now();
    } else if (answer) return answer;
    // Rejects once the tab is closed.
    await browser.tabs.get(tab.id!);
    if (Date.now() - start >= LIMIT) return 'failed';
    if (Date.now() - useful < SILENT) continue;
    // Both buttons were pressed, so this is not about logging in.
    if (!steps.length) return 'failed';
    if (!login) {
      login = true;
      await show(tab);
      onLogin();
    }
  }
}

export async function getFile(
  key: string,
  press: FileKind,
  report: (state: FileState) => void,
  signal: AbortSignal,
): Promise<void> {
  try {
    for (const tab of await browser.tabs.query({ url: YEDION_ORIGIN })) {
      const answer = await send(tab.id!, { press, key });
      if (!answer || typeof answer !== 'object' || !('focus' in answer)) continue;
      if (answer.focus) await show(tab);
      report('done');
      if (await pageStayed(tab.id!, signal)) return;
      break;
    }
    if (signal.aborted) return;
    report('working');
    const tab = await open();
    const end = await lead(tab, { press, key }, () => report('login'), signal);
    if (end === undefined) return;
    if (end === 'failed' || end === 'missing') return report(end);
    if (typeof end !== 'object') return report('failed');
    if (end.focus) await show(tab);
    report('done');
  } catch {
    if (!signal.aborted) report('failed');
  }
}

/** Always a new tab: the page in an open one may be old. It is closed again, unless it was shown. */
export async function loadList(
  load: 'exams' | 'semesters' | 'courseGrades',
  report: (state: FileState) => void,
  signal: AbortSignal,
): Promise<void> {
  let tab: Tab | undefined;
  let shown = false;
  const login = () => {
    shown = true;
    report('login');
  };
  try {
    report('working');
    tab = await open();
    const end = await lead(tab, { load }, login, signal);
    if (end !== undefined) report(end === 'loaded' ? 'done' : 'failed');
  } catch {
    if (!signal.aborted) report('failed');
  } finally {
    if (tab && !shown) await browser.tabs.remove(tab.id!).catch(() => {});
  }
}
