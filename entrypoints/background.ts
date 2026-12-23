import { openReminder, updateAlerts } from '../lib/alerts';
import { refresh, type RefreshResult } from '../lib/moodle/refresh';
import { loadTracker, type TrackerResult } from '../lib/moodle/tracker';
import { handOut, prepareAsk } from '../lib/yedion/ask';
import { connectYedion } from '../lib/yedion/yedionAccess';

const ALARM = 'refresh';

async function refreshAndAlert(): Promise<RefreshResult> {
  try {
    return await refresh();
  } finally {
    // Even after an unexpected failure: exam reminders do not depend on Moodle.
    await updateAlerts().catch((error) => console.error('Alerts failed', error));
  }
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

let tracking: Promise<TrackerResult> | undefined;

/** Only the dashboard asks for this: it costs two calls per course. */
function track(): Promise<TrackerResult> {
  tracking ??= loadTracker()
    .catch((error): TrackerResult => {
      console.error('Loading the dashboard failed', error);
      return { ok: false, error: 'UNEXPECTED_SHAPE' };
    })
    .finally(() => (tracking = undefined));
  return tracking;
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.runtime.openOptionsPage();
    void update();
    // An extension update drops registered scripts.
    void connectYedion();
  });
  browser.permissions.onAdded.addListener(() => void connectYedion());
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

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const asking = message as {
      ask?: { courseId: number; courseName: string };
      takeAsk?: { hasBox: boolean };
    };
    if (asking?.ask) {
      void prepareAsk(asking.ask.courseId, asking.ask.courseName).then(sendResponse);
      return true;
    }
    if (asking?.takeAsk) {
      void handOut(sender, asking.takeAsk.hasBox).then(sendResponse);
      return true;
    }
    if (message !== 'refresh' && message !== 'tracker') return;
    void (message === 'refresh' ? update() : track()).then(sendResponse);
    return true; // the response is sent later
  });

  // Chrome can drop alarms on restart, so check each time the worker starts.
  void browser.alarms.get(ALARM).then((alarm) => {
    if (!alarm) return browser.alarms.create(ALARM, { periodInMinutes: 30 });
  });
});
