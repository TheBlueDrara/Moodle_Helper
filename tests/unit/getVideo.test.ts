// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { getVideo } from '../../entrypoints/dashboard/getVideo';

test('a page that never loads ends after the time limit, with no rule and no tab left', async () => {
  vi.useFakeTimers();
  const updateSessionRules = vi.fn(async () => {});
  const remove = vi.fn(async () => {});
  Object.assign(browser.declarativeNetRequest, { updateSessionRules });
  Object.assign(browser.tabs, {
    create: async () => ({ id: 7 }),
    get: async () => ({ status: 'loading' }),
    remove,
  });
  const end = getVideo('https://moodle.example.ac.il/blocks/video/viewvideo.php?id=1', 'a.mp4');
  await vi.advanceTimersByTimeAsync(21_000);
  expect(await end).toBe('failed');
  expect(updateSessionRules).toHaveBeenCalledWith({ removeRuleIds: [7] });
  expect(remove).toHaveBeenCalledWith(7);
  vi.useRealTimers();
});

test('a hidden dashboard, whose timers wait a minute, still sees that the page opened', async () => {
  vi.useFakeTimers();
  const pageUrl = 'https://moodle.example.ac.il/blocks/video/viewvideo.php?id=1';
  let looks = 0;
  Object.assign(browser.declarativeNetRequest, { updateSessionRules: async () => {} });
  Object.assign(browser.scripting, { executeScript: async () => [{ result: '' }] });
  Object.assign(browser.tabs, {
    create: async () => ({ id: 7 }),
    remove: async () => {},
    get: async () => (looks++ ? { status: 'complete', url: pageUrl } : { status: 'loading' }),
  });
  const end = getVideo(pageUrl, 'a.mp4');
  await vi.advanceTimersByTimeAsync(0);
  expect(looks).toBe(1);
  vi.setSystemTime(Date.now() + 60_000);
  await vi.advanceTimersByTimeAsync(200);
  // Opened and read; the time limit alone would have said 'failed'.
  expect(await end).toBe('noVideo');
  vi.useRealTimers();
});
