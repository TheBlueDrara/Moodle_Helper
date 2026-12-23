import { expect, test, vi } from 'vitest';
import { YEDION_ORIGIN } from '../../lib/yedion/yedion';
import { connectYedion } from '../../lib/yedion/yedionAccess';

test.each([
  ['registers the reader', [], 'registerContentScripts'],
  ['brings an old registration up to date', [{ id: 'yedion' }], 'updateContentScripts'],
] as const)('%s', async (_, existing, expected) => {
  const scripting = {
    getRegisteredContentScripts: vi.fn().mockResolvedValue(existing),
    registerContentScripts: vi.fn().mockResolvedValue(undefined),
    updateContentScripts: vi.fn().mockResolvedValue(undefined),
  };
  Object.assign(browser, { scripting });
  Object.assign(browser.permissions, { contains: vi.fn().mockResolvedValue(true) });
  Object.assign(browser.tabs, { query: vi.fn().mockResolvedValue([]) });

  await connectYedion();
  expect(scripting[expected]).toHaveBeenCalledExactlyOnceWith([
    expect.objectContaining({ id: 'yedion', matches: [YEDION_ORIGIN] }),
  ]);
  const calls = [scripting.registerContentScripts, scripting.updateContentScripts];
  expect(calls.flatMap((c) => c.mock.calls)).toHaveLength(1);
});
