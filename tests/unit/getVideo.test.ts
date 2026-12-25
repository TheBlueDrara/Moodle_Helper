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
