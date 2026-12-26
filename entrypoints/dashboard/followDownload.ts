/**
 * The download of a queued recording, from before it is asked for until Chrome says how it ended.
 * Its address is compared in memory only, never saved or logged.
 */
import type { Browser } from 'wxt/browser';
import { settled } from '../../lib/notebook/download';

/** By then a download that was asked for is there. */
export const ARRIVE = 30_000;

/** Listens from now for the first download that fits. */
export function nextDownload(fits: (item: Browser.downloads.DownloadItem) => boolean) {
  let listener!: (item: Browser.downloads.DownloadItem) => void;
  const item = new Promise<number>((resolve) => {
    listener = (got) => fits(got) && resolve(got.id);
    browser.downloads.onCreated.addListener(listener);
  });
  return {
    /** Its id, or nothing after `ms`. */
    within: (ms: number) =>
      Promise.race([item, new Promise<undefined>((resolve) => setTimeout(resolve, ms))]),
    close: () => browser.downloads.onCreated.removeListener(listener),
  };
}

/** Whether it came whole. A stop, or leaving the page, cancels it. */
export async function follow(id: number, stop: AbortSignal, progress: (done: number) => void) {
  // No time limit: Chrome may be waiting for the student in its "save as" window.
  const poll = setInterval(async () => {
    const [item] = await browser.downloads.search({ id });
    if (item && item.totalBytes > 0) progress(item.bytesReceived / item.totalBytes);
  }, 1000);
  const leave = () => void browser.downloads.cancel(id);
  addEventListener('pagehide', leave);
  try {
    return (await settled(id, stop)) === 'complete';
  } finally {
    clearInterval(poll);
    removeEventListener('pagehide', leave);
  }
}
