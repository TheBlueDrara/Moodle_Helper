/**
 * Saves a video through Moodle's own video page, in a tab opened for it: the request is the page's
 * own, and only the headers of the answer are changed. The video's address is never saved or logged.
 */
import type { Browser } from 'wxt/browser';
import { attachment, videoAddress } from '../../lib/moodle/videoFile';

/** `page`: the video page did not open, as when logged out. */
export type VideoEnd = 'started' | 'page' | 'noVideo' | 'failed';

const TICK = 100;
/** By then the tab shows that the file was asked for. */
const GRACE = 1000;
const LIMIT = 20_000;

/**
 * Opens the video page in a tab of its own and reads the video's address. `tab.id` is set as soon
 * as there is a tab: whoever calls closes it.
 */
export async function openVideo(pageUrl: string, tab: { id?: number }) {
  const until = waiter(tab);
  tab.id = (await browser.tabs.create({ url: pageUrl, active: false })).id!;
  const page = await until(
    (t) => t.status === 'complete' && !t.pendingUrl && t.url !== 'about:blank',
  );
  // The address of another site is hidden from the extension.
  if (!page.url?.startsWith(`${pageUrl.split('?')[0]}?`)) return 'page';
  const [found] = await browser.scripting.executeScript({
    target: { tabId: tab.id },
    // A tab in the background may not load the video, so the source element counts too.
    func: () => {
      const video = document.querySelector('video');
      return video?.currentSrc || video?.src || video?.querySelector('source')?.src || '';
    },
  });
  const url = videoAddress(found?.result);
  return url ? { url, page: page.url, until } : 'noVideo';
}

/** Throws after the time limit, and once the tab is closed. */
function waiter(tab: { id?: number }) {
  const end = Date.now() + LIMIT;
  return async (done: (t: Browser.tabs.Tab) => boolean) => {
    while (Date.now() < end) {
      const now = await browser.tabs.get(tab.id!);
      if (done(now)) return now;
      await new Promise((resolve) => setTimeout(resolve, TICK));
    }
    throw new Error('timeout');
  };
}

/** The tab and its rule, both gone. */
export async function closeVideo(id: number | undefined) {
  if (id === undefined) return;
  // Both asked at once: a page that is being closed gets no second turn.
  await Promise.all([
    browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }).catch(() => {}),
    browser.tabs.remove(id).catch(() => {}),
  ]);
}

/** `stopped`: cancelled before the file was asked for. */
export async function getVideo(
  pageUrl: string,
  name: string,
  stopped = () => false,
): Promise<VideoEnd> {
  const tab: { id?: number } = {};
  const clean = () => closeVideo(tab.id);
  // The dashboard may be closed in the middle.
  addEventListener('pagehide', clean);
  try {
    const video = await openVideo(pageUrl, tab);
    if (typeof video === 'string') return video;
    const { url, page, until } = video;
    const id = tab.id!;
    await browser.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [id],
      addRules: [
        {
          id,
          condition: {
            urlFilter: `|${url}|`,
            tabIds: [id],
            resourceTypes: ['main_frame', 'sub_frame'],
          },
          action: {
            type: 'modifyHeaders',
            responseHeaders: [
              { header: 'content-disposition', operation: 'set', value: attachment(name) },
            ],
          },
        },
      ],
    });
    if (stopped()) return 'failed';
    await browser.scripting.executeScript({
      target: { tabId: id },
      func: (href: string) => {
        const link = document.createElement('a');
        link.href = href;
        document.body.append(link);
        link.click();
        link.remove();
      },
      args: [url],
    });
    // The tab is loading until the answer's headers came. Then it became a download and the page
    // stays; closing earlier would stop it. Anything else takes the tab to another address.
    await new Promise((resolve) => setTimeout(resolve, GRACE));
    const after = await until((tab) => tab.status === 'complete' && !tab.pendingUrl);
    return after.url === page ? 'started' : 'failed';
  } catch {
    return 'failed';
  } finally {
    removeEventListener('pagehide', clean);
    await clean();
  }
}
