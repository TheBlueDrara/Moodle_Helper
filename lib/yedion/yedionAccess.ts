/** Turning the מידע-נט connection on and off. */
import { YEDION_ORIGIN } from './yedion';

const ID = 'yedion';
const FILE = '/yedion.js';

async function connect() {
  if (!(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) return;
  // Registered at run time: a manifest content script would add a required site permission.
  const script = {
    id: ID,
    matches: [YEDION_ORIGIN],
    js: [FILE],
    runAt: 'document_idle' as const,
    persistAcrossSessions: true,
  };
  // A registration from an older version can have an older address, so always bring it up to date.
  const registered = await browser.scripting.getRegisteredContentScripts({ ids: [ID] });
  if (registered.length) await browser.scripting.updateContentScripts([script]);
  else await browser.scripting.registerContentScripts([script]);
  // Tabs that are still loading get the registered script.
  for (const { id } of await browser.tabs.query({ url: YEDION_ORIGIN, status: 'complete' })) {
    // Never inject twice: two listeners would press a button twice.
    if (await browser.tabs.sendMessage(id!, 'yedionPing').catch(() => false)) continue;
    await browser.scripting
      .executeScript({ target: { tabId: id! }, files: [FILE] })
      .catch((error) => console.warn('Could not read an open tab', error));
  }
}

let queue: Promise<void> = Promise.resolve();

/** One at a time, so concurrent triggers never register or inject twice. */
export function connectYedion(): Promise<void> {
  queue = queue.then(connect).catch((error) => console.error('Connecting failed', error));
  return queue;
}

export async function disconnectYedion() {
  await browser.scripting.unregisterContentScripts({ ids: [ID] }).catch(() => {});
  // Delete before giving up the access, so a failure there cannot keep the data.
  const saved = [
    'tests',
    'scores',
    'lessons',
    'exams',
    'semesters',
    'courseGrades',
    'asked',
    'askSent',
  ];
  await browser.storage.local.remove(saved);
  // The names of exams and tests that were announced.
  const { reminded } = await browser.storage.local.get('reminded');
  if (Array.isArray(reminded)) {
    const kept = (reminded as string[]).filter((key) => !/^(exam|appeal):/.test(key));
    await browser.storage.local.set({ reminded: kept });
  }
  await browser.storage.session.remove('askPending');
  await browser.permissions.remove({ origins: [YEDION_ORIGIN] });
}
