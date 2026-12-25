/**
 * Runs inside מידע-נט pages, once the user has connected it. Makes no requests of its own: it only
 * presses the site's buttons, when the user asks for that in the dashboard.
 */
import type { AskShown } from '../lib/yedion/ask';
import { fillAsked, isAsked, pressAsk } from '../lib/yedion/askNote';
import {
  readCourseGrades,
  readExams,
  readLessons,
  readSemesters,
  withChanges,
  type Exam,
} from '../lib/yedion/schedule';
import { findButton, findStep, readTests, type FileKind, type Step } from '../lib/yedion/yedion';

/** `found` is undefined on other pages. A page that cannot be read keeps the older list. */
async function keep(key: string, field: 'tests' | 'items', found: unknown[] | string | undefined) {
  if (!found) return;
  let data: object = { [field]: found, readAt: Date.now() };
  const previous = async () =>
    (await browser.storage.local.get(key))[key] as { items?: Exam[] } | undefined;
  if (found === 'unreadable') {
    data = { ...((await previous()) ?? { ...data, [field]: [] }), unreadable: true };
  } else if (key === 'exams') {
    // Before the older list is overwritten.
    const older = (await previous())?.items ?? [];
    data = { ...data, items: withChanges(older, found as Exam[], Date.now()) };
  }
  await browser.storage.local.set({ [key]: data });
}

async function save() {
  await Promise.all([
    keep('tests', 'tests', readTests(document)),
    keep('lessons', 'items', readLessons(document)),
    keep('exams', 'items', readExams(document)),
  ]);
}

/** The site fills in the lessons table about a second after the page has loaded. */
function waitForLessons() {
  const table = document.querySelector('.TimeTable_tbl');
  if (!table || table.childElementCount) return;
  const observer = new MutationObserver(() => {
    if (!table.childElementCount) return;
    observer.disconnect();
    void keep('lessons', 'items', readLessons(document));
  });
  observer.observe(table, { childList: true });
}

/**
 * What the forms of two lists are set to before "run": "שנתי" for both semesters in one list, and all
 * years for the grades. False, and nothing pressed, when a choice is not offered.
 */
const FORMS = {
  exams: [],
  semesters: [['R1C2', '0']],
  courseGrades: [
    ['R1C1', '-1'],
    ['R1C2', '0'],
  ],
};

function choose(choices: string[][]) {
  const found = choices.flatMap(([id, value]) => {
    const select = document.querySelector<HTMLSelectElement>(`select#${id}`);
    const offered = select && [...select.options].some((option) => option.value === value);
    return offered ? [[select, value!] as const] : [];
  });
  if (found.length < choices.length) return false;
  for (const [select, value] of found) {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return true;
}

const READERS = { exams: readExams, semesters: readSemesters, courseGrades: readCourseGrades };

export default defineUnlistedScript(() => {
  void save();
  waitForLessons();
  void fillAsked();
  // One step per page load.
  let stepping = false;
  let pressed = false;
  /** Answers with the step, and takes it a second later. */
  const stepOn = (next: ReturnType<typeof findStep>, steps?: Step[]) => {
    // Without `steps` this is a tab of the user's, which is never moved.
    if (stepping || !next || !steps?.includes(next.step)) return false;
    stepping = true;
    setTimeout(() => next.button.click(), 1000);
    return { did: next.step };
  };
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const request = message as
      | 'yedionPing'
      | 'yedionPressed'
      | {
          load?: keyof typeof READERS;
          press?: FileKind;
          key: string;
          steps?: Step[];
          askThere?: string;
          askSend?: AskShown;
        };
    if (request === 'yedionPing') {
      // Also reads the page again, for a reconnect after the saved tests were deleted.
      void save();
      sendResponse(true);
    } else if (request === 'yedionPressed') {
      sendResponse(pressed);
    } else if (request?.askSend) {
      sendResponse(pressAsk(request.askSend));
    } else if (request?.askThere) {
      sendResponse(isAsked(request.askThere));
    } else if (request?.load) {
      const { load, steps } = request;
      // The timetable and grades lists are read only here, never in save(): on the user's own screen
      // they may hold another year or one semester, and would replace the full list.
      const found = READERS[load](document);
      if (!found) {
        const next = findStep(document, load);
        if (next?.step === 'run' && steps?.includes('run') && !stepping) {
          if (!choose(FORMS[load])) return sendResponse('unreadable');
        }
        return sendResponse(stepOn(next, steps));
      }
      // Only once it is saved: the tab is closed on this answer.
      void keep(load, 'items', found).then(
        () => sendResponse(Array.isArray(found) ? 'loaded' : 'unreadable'),
        () => sendResponse('unreadable'),
      );
      return true;
    } else if (request?.press) {
      const button = findButton(document, request.key, request.press);
      if (button) {
        pressed = true;
        // Chrome blocks a new tab without a click of the user's own. In this tab it downloads.
        button.dataset.target = '';
        // A switch here is needed only if the site asks "are you sure" first.
        sendResponse({ focus: button.dataset.confirm === 'true' });
        // Answer first: the site's confirm dialog would hold the answer back.
        setTimeout(() => button.click());
        return;
      }
      const tests = readTests(document);
      if (Array.isArray(tests) && !tests.some((test) => test.key === request.key)) {
        return sendResponse('missing');
      }
      sendResponse(stepOn(findStep(document), request.steps));
    }
  });
});
