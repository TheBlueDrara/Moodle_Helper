import { openReminder, updateAlerts } from '../lib/alerts';
import { refresh, type RefreshResult } from '../lib/refresh';

const ALARM = 'refresh';

async function refreshAndAlert(): Promise<RefreshResult> {
  const result = await refresh();
  await updateAlerts().catch((error) => console.error('Alerts failed', error));
  return result;
}

let running: Promise<RefreshResult> | undefined;

/** Overlapping triggers share one run, so nothing is fetched or announced twice. */
function update(): Promise<RefreshResult> {
  running ??= refreshAndAlert()
    .catch((error): RefreshResult => {
      console.error('Refresh failed', error);
      return { ok: false, error: 'UNEXPECTED_SHAPE' };
    })
    .finally(() => (running = undefined));
  return running;
}

/** A run already under way may have read the old settings, so let it finish and run again. */
async function updateAfterChange() {
  await running;
  await update();
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage();
    void update();
  });
  // Chrome forgets the badge when it closes.
  browser.runtime.onStartup.addListener(() => void update());
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) void update();
  });
  browser.permissions.onRemoved.addListener(() => void updateAfterChange());
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.baseUrl || changes.reminders)) void updateAfterChange();
  });
  browser.notifications.onClicked.addListener((key) => void openReminder(key));

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message !== 'refresh') return;
    void update().then(sendResponse);
    return true; // the response is sent later
  });

  // Chrome can drop alarms on restart, so check each time the worker starts.
  void browser.alarms.get(ALARM).then((alarm) => {
    if (!alarm) return browser.alarms.create(ALARM, { periodInMinutes: 30 });
  });
});
