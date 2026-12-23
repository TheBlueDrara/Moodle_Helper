/** Runs inside מידע-נט pages, once the user has connected it. Makes no requests of its own. */
import { readExams, readLessons } from '../lib/yedion/schedule';
import { findButton, readTests, type FileKind } from '../lib/yedion/yedion';

/** `found` is undefined on other pages. A page that cannot be read keeps the older list. */
async function keep(key: string, field: 'tests' | 'items', found: unknown[] | string | undefined) {
  if (!found) return;
  let data: object = { [field]: found, readAt: Date.now() };
  if (found === 'unreadable') {
    const previous = (await browser.storage.local.get(key))[key] as object | undefined;
    data = { ...(previous ?? { ...data, [field]: [] }), unreadable: true };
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

export default defineUnlistedScript(() => {
  void save();
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const request = message as 'yedionPing' | { press?: FileKind; key: string };
    if (request === 'yedionPing') {
      // Also reads the page again, for a reconnect after the saved tests were deleted.
      void save();
      sendResponse(true);
    } else if (request?.press) {
      const button = findButton(document, request.key, request.press);
      if (!button) return sendResponse(false);
      // A file in a new tab needs no switch here, unless the site asks "are you sure" first.
      sendResponse({
        focus: button.dataset.target !== '_blank' || button.dataset.confirm === 'true',
      });
      // Answer first: the site's confirm dialog would hold the answer back.
      setTimeout(() => button.click());
    }
  });
});
