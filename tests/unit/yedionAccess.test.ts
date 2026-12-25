import { expect, test, vi } from 'vitest';
import { YEDION_ORIGIN } from '../../lib/yedion/yedion';
import { connectYedion, disconnectYedion } from '../../lib/yedion/yedionAccess';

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

test('disconnecting deletes what was read, the timetable list too', async () => {
  Object.assign(browser, { scripting: { unregisterContentScripts: vi.fn().mockResolvedValue(0) } });
  Object.assign(browser.permissions, { remove: vi.fn().mockResolvedValue(true) });
  await browser.storage.local.set({
    semesters: { items: [] },
    courseGrades: {},
    lessons: {},
    baseUrl: 'x',
    reminded: ['exam:5:אלגברה|מבחן|א', 'appeal:5:אלגברה|מבחן', '7:5'],
  });
  await disconnectYedion();
  expect(await browser.storage.local.get(null)).toEqual({ baseUrl: 'x', reminded: ['7:5'] });
});
