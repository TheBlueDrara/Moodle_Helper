import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getBaseUrl, saveMoodleUrl } from '../../lib/settings';

const request = vi.fn();
const remove = vi.fn();

beforeEach(() => {
  fakeBrowser.reset();
  request.mockReset().mockResolvedValue(true);
  remove.mockReset().mockResolvedValue(true);
  Object.assign(browser.permissions, { request, remove });
});

test('saves the address once access is granted', async () => {
  expect(await saveMoodleUrl('moodle.colman.ac.il/my/')).toBe('saved');
  expect(request).toHaveBeenCalledWith({ origins: ['https://moodle.colman.ac.il/*'] });
  expect(await getBaseUrl()).toBe('https://moodle.colman.ac.il');
  expect(remove).not.toHaveBeenCalled();
});

test('requests access synchronously, while the click still counts', () => {
  void saveMoodleUrl('moodle.colman.ac.il');
  expect(request).toHaveBeenCalledOnce();
});

test('keeps the old address when access is denied', async () => {
  await saveMoodleUrl('old.example.com');
  request.mockResolvedValue(false);
  expect(await saveMoodleUrl('new.example.com')).toBe('denied');
  expect(await getBaseUrl()).toBe('https://old.example.com');
  expect(remove).not.toHaveBeenCalled();
});

test('drops access to the previous site after a change', async () => {
  await saveMoodleUrl('old.example.com');
  await saveMoodleUrl('new.example.com');
  expect(remove).toHaveBeenCalledWith({ origins: ['https://old.example.com/*'] });
});

test('does not ask for access to an invalid address', async () => {
  expect(await saveMoodleUrl('http://moodle.colman.ac.il')).toBe('notHttps');
  expect(request).not.toHaveBeenCalled();
});
