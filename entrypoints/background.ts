import { openReminder, updateAlerts } from '../lib/alerts';
import { checkGrades } from '../lib/gradeAlerts';
import { refresh, type RefreshResult } from '../lib/moodle/refresh';
import { loadSearchList, type SearchResult } from '../lib/moodle/search';
import { loadTracker, type TrackerResult } from '../lib/moodle/tracker';
import { checkMinutes } from '../lib/settings';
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

let queue: Promise<unknown> = Promise.resolve();

/** The dashboard load and the grade check both write the known grades, so they never overlap. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
}

let tracking: Promise<TrackerResult> | undefined;

/** Only the dashboard asks for this: it costs two calls per course. */
function track(): Promise<TrackerResult> {
  tracking ??= inTurn(loadTracker)
    .catch((error): TrackerResult => {
      console.error('Loading the dashboard failed', error);
      return { ok: false, error: 'UNEXPECTED_SHAPE' };
    })
    .finally(() => (tracking = undefined));
  return tracking;
}

let indexing: Promise<SearchResult> | undefined;

/** The search list: one call per course. */
function index(): Promise<SearchResult> {
  indexing ??= loadSearchList()
    .catch((error): SearchResult => {
      console.error('Loading the search list failed', error);
      return { ok: false, error: 'UNEXPECTED_SHAPE' };
    })
    .finally(() => (indexing = undefined));
  return indexing;
}

/** Only a missing or different alarm is made: making it anew restarts the countdown. */
async function schedule() {
  const [periodInMinutes, alarm] = await Promise.all([checkMinutes(), browser.alarms.get(ALARM)]);
  if (alarm?.periodInMinutes !== periodInMinutes) {
    await browser.alarms.create(ALARM, { periodInMinutes });
  }
}

async function onAlarm() {
  if (!(await update()).ok) return;
  await inTurn(checkGrades).catch((error) => console.error('Checking grades failed', error));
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
    if (name === ALARM) void onAlarm();
  });
  browser.permissions.onRemoved.addListener(() => void updateAfterChange());
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.baseUrl || changes.reminders || changes.reminderDays))
      void updateAfterChange();
  });
  // Own tasks are no reason to ask Moodle for anything.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.ownTasks) {
      void updateAlerts().catch((error) => console.error('Alerts failed', error));
    }
  });
  browser.storage.onChanged.addListener((changes, area) => {
    // Switched on: what was graded meanwhile is not news.
    if (area === 'local' && changes.gradeAlerts?.newValue === true) {
      void inTurn(() => browser.storage.local.remove('knownGrades'));
    }
  });
  browser.notifications.onClicked.addListener((key) => void openReminder(key));

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const asking = message as {
      ask?: { courseId: number; courseName: string; id?: string };
      takeAsk?: { hasBox: boolean };
    };
    if (asking?.takeAsk) {
      void handOut(sender, asking.takeAsk.hasBox).then(sendResponse);
      return true;
    }
    // The rest is for our own pages only, never for a script inside a site's page.
    if (!sender.url?.startsWith(browser.runtime.getURL('/'))) return;
    if (asking?.ask) {
      const { courseId, courseName, id } = asking.ask;
      void prepareAsk(courseId, courseName, id).then(sendResponse);
      return true;
    }
    if (message !== 'refresh' && message !== 'tracker' && message !== 'index') return;
    const run = message === 'refresh' ? update : message === 'tracker' ? track : index;
    void run().then(sendResponse);
    return true; // the response is sent later
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.checkMinutes) void schedule();
  });
  // Chrome can drop alarms on restart, so check each time the worker starts.
  void schedule();
});
