/** Runs inside מידע-נט pages, once the user has connected it. Makes no requests of its own. */
import { findButton, readTests, type FileKind, type TestsData } from '../lib/yedion/yedion';

async function save() {
  const tests = readTests(document);
  if (!tests) return;
  let data: TestsData = { tests: [], readAt: Date.now() };
  if (tests === 'unreadable') {
    const previous = (await browser.storage.local.get('tests')).tests as TestsData | undefined;
    data = { ...(previous ?? data), unreadable: true };
  } else {
    data.tests = tests;
  }
  await browser.storage.local.set({ tests: data });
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
