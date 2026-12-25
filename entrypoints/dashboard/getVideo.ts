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

export async function getVideo(pageUrl: string, name: string): Promise<VideoEnd> {
  const end = Date.now() + LIMIT;
  let id: number | undefined;
  const clean = async () => {
    if (id === undefined) return;
    await browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
    await browser.tabs.remove(id).catch(() => {});
  };
  // Throws on the time limit, and once the tab is closed.
  async function until(done: (tab: Browser.tabs.Tab) => boolean) {
    while (Date.now() < end) {
      const tab = await browser.tabs.get(id!);
      if (done(tab)) return tab;
      await new Promise((resolve) => setTimeout(resolve, TICK));
    }
    throw new Error('timeout');
  }
  // The dashboard may be closed in the middle.
  addEventListener('pagehide', clean);
  try {
    id = (await browser.tabs.create({ url: pageUrl, active: false })).id!;
    const page = await until(
      (tab) => tab.status === 'complete' && !tab.pendingUrl && tab.url !== 'about:blank',
    );
    // The address of another site is hidden from the extension.
    if (!page.url?.startsWith(`${pageUrl.split('?')[0]}?`)) return 'page';
    const [found] = await browser.scripting.executeScript({
      target: { tabId: id },
      // A tab in the background may not load the video, so the source element counts too.
      func: () => {
        const video = document.querySelector('video');
        return video?.currentSrc || video?.src || video?.querySelector('source')?.src || '';
      },
    });
    const url = videoAddress(found?.result);
    if (!url) return 'noVideo';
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
    return after.url === page.url ? 'started' : 'failed';
  } catch {
    return 'failed';
  } finally {
    removeEventListener('pagehide', clean);
    await clean();
  }
}
