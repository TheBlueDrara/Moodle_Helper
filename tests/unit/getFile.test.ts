import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getFile, type FileState } from '../../entrypoints/dashboard/getFile';

const send = vi.fn();
const get = vi.fn();
const update = vi.fn();
const create = vi.fn();
const query = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  fakeBrowser.reset();
  send.mockReset().mockRejectedValue(new Error('no page yet'));
  get.mockReset().mockResolvedValue({});
  update.mockReset().mockResolvedValue({});
  create.mockReset().mockResolvedValue({ id: 7, windowId: 1 });
  query.mockReset().mockResolvedValue([]);
  Object.assign(browser.tabs, { sendMessage: send, get, update, create, query });
  Object.assign(browser.windows, { update: vi.fn().mockResolvedValue({}) });
});
afterEach(() => void vi.useRealTimers());

const states: FileState[] = [];
function start(signal = new AbortController().signal) {
  states.length = 0;
  return getFile('k', 'notebook', (s) => states.push(s), signal);
}
const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);
const asked = () => send.mock.calls.map(([, message]) => message.steps);

test('an open tests tab is enough, and is never asked to move', async () => {
  query.mockResolvedValue([{ id: 3, windowId: 1 }]);
  send.mockResolvedValueOnce({ focus: false }).mockResolvedValue(true);
  void start();
  await seconds(0);
  expect(states).toEqual(['done']);
  await seconds(10);
  expect(states).toEqual(['done']);
  expect(send.mock.calls[0]).toEqual([3, { press: 'notebook', key: 'k', steps: undefined }]);
  expect(send.mock.calls.slice(1).every(([, message]) => message === 'yedionPressed')).toBe(true);
  expect(create).not.toHaveBeenCalled();
});

test('an old tests tab that lost its login: goes on in a new tab', async () => {
  query.mockResolvedValue([{ id: 3, windowId: 1 }]);
  send.mockResolvedValueOnce({ focus: false }).mockResolvedValueOnce(true);
  // The page that came instead of the file, then the new tab.
  send.mockResolvedValueOnce(false).mockResolvedValue({ focus: false });
  void start();
  await seconds(3);
  expect(states).toEqual(['done', 'working', 'done']);
  expect(create).toHaveBeenCalledTimes(1);
});

test('closing the tests tab, or pressing again, ends the watch', async () => {
  query.mockResolvedValue([{ id: 3, windowId: 1 }]);
  send.mockResolvedValueOnce({ focus: false });
  get.mockRejectedValue(new Error('No tab'));
  void start();
  await seconds(10);
  expect(states).toEqual(['done']);

  send.mockResolvedValueOnce({ focus: false });
  get.mockResolvedValue({});
  const controller = new AbortController();
  void start(controller.signal);
  await seconds(0);
  controller.abort();
  await seconds(10);
  expect(states).toEqual(['done']);
  expect(create).not.toHaveBeenCalled();
});

test('a new tab in the background, each step once, then the file', async () => {
  send
    .mockRejectedValueOnce(new Error('loading'))
    .mockResolvedValueOnce({ did: 'menu' })
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce({ did: 'run' })
    .mockResolvedValueOnce({ focus: false });
  void start();
  await seconds(3);
  expect(create).toHaveBeenCalledWith({
    url: 'https://wwwi.colman.ac.il/yedion/login.aspx',
    active: false,
  });
  expect(asked()).toEqual([['menu', 'run'], ['menu', 'run'], ['run'], ['run'], []]);
  expect(states).toEqual(['working', 'done']);
  expect(update).not.toHaveBeenCalled();
});

test('silence shows the tab for the login, once, and the steps go on', async () => {
  send.mockResolvedValue(false);
  void start();
  await seconds(11.5);
  expect(update).not.toHaveBeenCalled();
  await seconds(1);
  expect(update.mock.calls).toEqual([[7, { active: true }]]);
  await seconds(30);
  expect(update).toHaveBeenCalledTimes(1);
  send.mockResolvedValueOnce({ did: 'menu' }).mockResolvedValueOnce({ did: 'run' });
  send.mockResolvedValue('missing');
  await seconds(2);
  expect(states).toEqual(['working', 'login', 'missing']);
});

test('both buttons pressed and then nothing is a failure, not a login', async () => {
  send.mockResolvedValueOnce({ did: 'menu' }).mockResolvedValueOnce({ did: 'run' });
  send.mockResolvedValue(false);
  void start();
  await seconds(14);
  expect(states).toEqual(['working', 'failed']);
  expect(update).not.toHaveBeenCalled();
});

test('it gives up after two minutes, at once when the tab is closed', async () => {
  void start();
  await seconds(119);
  expect(states).toEqual(['working', 'login']);
  await seconds(2);
  expect(states).toEqual(['working', 'login', 'failed']);

  get.mockRejectedValue(new Error('No tab'));
  void start();
  await seconds(1);
  expect(states).toEqual(['working', 'failed']);
});

test('leaving the page stops it', async () => {
  const controller = new AbortController();
  void start(controller.signal);
  await seconds(1);
  controller.abort();
  await seconds(30);
  expect(send).toHaveBeenCalledTimes(2);
  expect(states).toEqual(['working']);
});
