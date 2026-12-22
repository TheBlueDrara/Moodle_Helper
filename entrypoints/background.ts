import { refresh, type RefreshResult } from '../lib/refresh';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage();
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message !== 'refresh') return;
    refresh().then(sendResponse, (error) => {
      console.error('Refresh failed', error);
      sendResponse({ ok: false, error: 'UNEXPECTED_SHAPE' } satisfies RefreshResult);
    });
    return true; // the response is sent later
  });
});
