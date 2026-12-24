/**
 * Downloads a test's file through a מידע-נט tab: one that already shows the tests, else one opened
 * here and led to them.
 */
import { YEDION_LOGIN, YEDION_ORIGIN, type FileKind, type Step } from '../../lib/yedion/yedion';

export type FileState = 'working' | 'login' | 'done' | 'failed' | 'missing';

/** The content script's answer to a press; false or nothing when it can do nothing. */
type Answer = { focus: boolean } | { did: Step } | 'missing' | false | undefined;

const TICK = 500;
const SILENT = 12_000;
const LIMIT = 120_000;
const WATCH = 10;

async function show(tab: { id?: number; windowId: number }) {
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

export async function getFile(
  key: string,
  press: FileKind,
  report: (state: FileState) => void,
  signal: AbortSignal,
): Promise<void> {
  const ask = (id: number, steps?: Step[]): Promise<Answer> =>
    browser.tabs.sendMessage(id, { press, key, steps }).catch(() => undefined);
  try {
    for (const tab of await browser.tabs.query({ url: YEDION_ORIGIN })) {
      const answer = await ask(tab.id!);
      if (!answer || typeof answer !== 'object' || !('focus' in answer)) continue;
      if (answer.focus) await show(tab);
      report('done');
      if (await pageStayed(tab.id!, signal)) return;
      break;
    }
    if (signal.aborted) return;
    report('working');
    const tab = await browser.tabs.create({ url: YEDION_LOGIN, active: false });
    const start = Date.now();
    let useful = start;
    let steps: Step[] = ['menu', 'run'];
    let login = false;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, TICK));
      if (signal.aborted) return;
      // While the page loads, or on the login site, nothing answers.
      const answer = await ask(tab.id!, steps);
      if (signal.aborted) return;
      if (answer === 'missing') return report('missing');
      if (answer && 'did' in answer) {
        steps = steps.filter((step) => step !== answer.did);
        useful = Date.now();
      } else if (answer) {
        if (answer.focus) await show(tab);
        return report('done');
      }
      // Rejects once the tab is closed.
      await browser.tabs.get(tab.id!);
      if (Date.now() - start >= LIMIT) return report('failed');
      if (Date.now() - useful < SILENT) continue;
      // Both buttons were pressed, so this is not about logging in.
      if (!steps.length) return report('failed');
      if (!login) {
        login = true;
        await show(tab);
        report('login');
      }
    }
  } catch {
    if (!signal.aborted) report('failed');
  }
}
