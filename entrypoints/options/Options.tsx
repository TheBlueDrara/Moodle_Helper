import { Icon } from '../../components/Icon';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_MOODLE_URL } from '../../lib/moodle/moodleUrl';
import { t } from '../../lib/page';
import { readKnownGrades } from '../../lib/moodle/knownGrades';
import {
  CHECK_MINUTES,
  checkMinutes,
  gradeAlertsEnabled,
  getBaseUrl,
  REMINDER_DAYS,
  reminderDays,
  remindersEnabled,
  saveMoodleUrl,
  type SaveResult,
} from '../../lib/settings';
import { useSetup } from '../../lib/useSetup';
import { requestYedion, useYedion } from '../../lib/useYedion';
import { disconnectYedion } from '../../lib/yedion/yedionAccess';

const ERROR_KEYS = {
  invalid: 'urlInvalid',
  notHttps: 'urlNotHttps',
  notCollege: 'urlNotCollege',
  denied: 'accessDenied',
  failed: 'saveFailed',
} as const;

/** "נשמר" with its check beside the control that was changed, only once the save worked. */
function useSaved() {
  const [said, setSaid] = useState<{ ok: boolean }>();
  useEffect(() => {
    // A failure stays.
    if (!said?.ok) return;
    const timer = setTimeout(() => setSaid(undefined), 3000);
    return () => clearTimeout(timer);
  }, [said]);
  return {
    // Always there, or a screen reader misses the first words put in it.
    mark: (
      <span role="status" class={said && !said.ok ? 'error' : 'ok-mark'}>
        {said?.ok && <Icon name="check" />}
        {said && t(said.ok ? 'savedMark' : 'saveFailed')}
      </span>
    ),
    said: () => setSaid({ ok: true }),
    failed: () => setSaid({ ok: false }),
    clear: () => setSaid(undefined),
    save: (values: Record<string, unknown>) =>
      void browser.storage.local.set(values).then(
        () => setSaid({ ok: true }),
        () => setSaid({ ok: false }),
      ),
  };
}

/** The button to focus once it is on screen: the one that was pressed is gone by then. */
function useFocusNext() {
  const next = useRef<string>(undefined);
  const at = (id: string) => (element: HTMLElement | null) => {
    if (!element || next.current !== id) return;
    next.current = undefined;
    element.focus();
  };
  return [at, (id: string) => (next.current = id)] as const;
}

function Reminders() {
  const toggle = useSaved();
  const lead = useSaved();
  const [saved, setSaved] = useState<{ enabled: boolean; days: number }>();
  useEffect(() => {
    void Promise.all([remindersEnabled(), reminderDays()]).then(([enabled, days]) =>
      setSaved({ enabled, days }),
    );
  }, []);
  return (
    <>
      <div class="set">
        <label class="toggle">
          <input
            type="checkbox"
            aria-describedby="exam-hint"
            checked={saved?.enabled ?? true}
            disabled={!saved}
            onChange={(e) => {
              const reminders = e.currentTarget.checked;
              setSaved({ ...saved!, enabled: reminders });
              toggle.save({ reminders });
            }}
          />
          {t('remindersLabel')}
        </label>
        {toggle.mark}
      </div>
      <div class="set lead">
        <label class="toggle">
          {t('reminderLead')}
          <select
            value={String(saved?.days ?? 3)}
            disabled={!saved?.enabled}
            onChange={(e) => {
              const days = Number(e.currentTarget.value);
              setSaved({ ...saved!, days });
              lead.save({ reminderDays: days });
            }}
          >
            {REMINDER_DAYS.map((days) => (
              <option key={days} value={days}>
                {t(`reminderDays_${days}`)}
              </option>
            ))}
          </select>
        </label>
        {lead.mark}
      </div>
      <p id="exam-hint" class="muted">
        {t('examReminderHint')} {t('ownReminderHint')}
      </p>
    </>
  );
}

function CheckEvery() {
  const [minutes, setMinutes] = useState<number>();
  const every = useSaved();
  useEffect(() => void checkMinutes().then(setMinutes), []);
  return (
    <>
      <div class="set every">
        <label class="toggle">
          {t('checkEvery')}
          <select
            aria-describedby="every-hint"
            value={String(minutes ?? 30)}
            disabled={minutes === undefined}
            onChange={(e) => {
              const checkMinutes = Number(e.currentTarget.value);
              setMinutes(checkMinutes);
              every.save({ checkMinutes });
            }}
          >
            {CHECK_MINUTES.map((value) => (
              <option key={value} value={value}>
                {t(`checkMinutes_${value}`)}
              </option>
            ))}
          </select>
        </label>
        {every.mark}
      </div>
      <p id="every-hint" class="muted">
        {t('checkEveryHint')}
      </p>
    </>
  );
}

async function lastGradeCheck() {
  const baseUrl = await getBaseUrl();
  return baseUrl ? (await readKnownGrades(baseUrl))?.checkedAt : undefined;
}

function GradeAlerts() {
  const [enabled, setEnabled] = useState<boolean>();
  const [checkedAt, setCheckedAt] = useState<number>();
  const grades = useSaved();
  useEffect(() => {
    void Promise.all([gradeAlertsEnabled(), lastGradeCheck()]).then(([on, at]) => {
      setEnabled(on);
      setCheckedAt(at);
    });
  }, []);
  return (
    <>
      <div class="set">
        <label class="toggle">
          <input
            type="checkbox"
            aria-describedby="grade-hint"
            checked={enabled ?? true}
            disabled={enabled === undefined}
            onChange={(e) => {
              const gradeAlerts = e.currentTarget.checked;
              setEnabled(gradeAlerts);
              // Switching on starts over, so the old date no longer holds.
              if (gradeAlerts) setCheckedAt(undefined);
              grades.save({ gradeAlerts });
            }}
          />
          {t('gradeAlertsLabel')}
        </label>
        {grades.mark}
      </div>
      <p id="grade-hint" class="muted">
        {t('gradeAlertsHint')}
      </p>
      {enabled && (
        <p class="muted">
          {checkedAt === undefined ? (
            t('gradeAlertsNever')
          ) : (
            <>
              {t('gradeAlertsChecked')}{' '}
              <bdi>
                {new Intl.DateTimeFormat(t('locale'), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(checkedAt)}
              </bdi>
            </>
          )}
        </p>
      )}
    </>
  );
}

/** The choice of dark mode, '' as the computer. public/theme.js says why it is in localStorage. */
function savedTheme() {
  try {
    const theme = localStorage.getItem('theme');
    return theme === 'dark' || theme === 'light' ? theme : '';
  } catch {
    return '';
  }
}

function Display() {
  const mark = useSaved();
  const [theme, setTheme] = useState(savedTheme);
  useEffect(() => {
    const again = () => setTheme(savedTheme());
    addEventListener('storage', again);
    return () => removeEventListener('storage', again);
  }, []);
  return (
    <section class="card">
      <h2>{t('settingsDisplay')}</h2>
      <div class="set">
        <label class="toggle">
          {t('themeLabel')}
          <select
            value={theme}
            onChange={(e) => {
              const chosen = e.currentTarget.value;
              try {
                if (chosen) localStorage.setItem('theme', chosen);
                else localStorage.removeItem('theme');
              } catch {
                e.currentTarget.value = theme;
                mark.failed();
                return;
              }
              // Applies it here: a page does not hear of its own writes.
              dispatchEvent(new StorageEvent('storage', { key: 'theme' }));
              mark.said();
            }}
          >
            <option value="">{t('themeAuto')}</option>
            <option value="dark">{t('themeDark')}</option>
            <option value="light">{t('themeLight')}</option>
          </select>
        </label>
        {mark.mark}
      </div>
    </section>
  );
}

const nothing = async () => ({});

/** Connecting, and the only place that disconnects and deletes. `plain`: not the page's next step. */
function Yedion({ access, plain }: { access?: boolean; plain?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [focus, focusNext] = useFocusNext();
  const cancel = () => {
    focusNext('disconnect');
    setAsking(false);
  };
  if (access === undefined) return null;
  return (
    <section class="card">
      <h2>{t('settingsYedion')}</h2>
      {access ? (
        <>
          <p>
            <Icon name="check" />
            {t('yedionConnected')}
          </p>
          <p class="muted" id="yedion-deletes">
            {t('yedionDeletes')}
          </p>
          {asking ? (
            <div
              role="group"
              aria-label={t('yedionAsk')}
              aria-describedby="yedion-deletes"
              onKeyDown={(e) => e.key === 'Escape' && cancel()}
            >
              <p>{t('yedionAsk')}</p>
              <button
                type="button"
                class="danger"
                onClick={() => {
                  focusNext('connect');
                  setAsking(false);
                  void disconnectYedion();
                }}
              >
                {t('testsDisconnect')}
              </button>{' '}
              <button type="button" ref={focus('cancel')} onClick={cancel}>
                {t('cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              class="danger"
              ref={focus('disconnect')}
              aria-describedby="yedion-deletes"
              onClick={() => {
                focusNext('cancel');
                setAsking(true);
              }}
            >
              {t('testsDisconnect')}
            </button>
          )}
        </>
      ) : (
        <>
          <p>{t('yedionFor')}</p>
          <button
            type="button"
            class={plain ? undefined : 'primary'}
            ref={focus('connect')}
            onClick={requestYedion}
          >
            {t('testsConnect')}
          </button>
        </>
      )}
    </section>
  );
}

export function Options() {
  const setup = useSetup();
  const yedion = useYedion(nothing)?.access;
  const [draft, setDraft] = useState<string>();
  const [result, setResult] = useState<SaveResult | 'failed'>();
  // The connected address is one line until someone wants to change it.
  const [editing, setEditing] = useState(false);
  /** Moodle was connected on this visit: what to do next comes first. */
  const [fresh, setFresh] = useState(false);
  const address = useSaved();
  const [focus, focusNext] = useFocusNext();
  const saved = 'baseUrl' in setup ? setup.baseUrl : undefined;

  const connected = setup.state === 'ready';

  const submit = (event: Event) => {
    event.preventDefault();
    address.clear();
    saveMoodleUrl(draft ?? saved ?? DEFAULT_MOODLE_URL).then(
      (next) => {
        setResult(next);
        if (next !== 'saved') return;
        setDraft(undefined);
        setEditing(false);
        const first = !connected && yedion === false;
        if (first) setFresh(true);
        focusNext(first ? 'open' : 'change');
        address.said();
      },
      () => setResult('failed'),
    );
  };

  if (setup.state === 'loading') return null;
  const error = result && result !== 'saved' ? t(ERROR_KEYS[result]) : undefined;
  const closed = connected && !editing && !error;
  const moodle = (
    <section class="card" key="moodle">
      <h2>{t('settingsConnection')}</h2>
      <div class="set connected">
        {closed && (
          <p>
            <Icon name="check" />
            {t('connectedTo')}
            <bdi>{setup.baseUrl}</bdi>
          </p>
        )}
        {address.mark}
        {closed && (
          <button
            type="button"
            class="quiet change"
            ref={focus('change')}
            onClick={() => {
              focusNext('url');
              address.clear();
              setEditing(true);
            }}
          >
            {t('changeUrl')}
          </button>
        )}
      </div>
      {!closed && (
        <form onSubmit={submit} noValidate>
          <label for="url">{t('urlLabel')}</label>
          <input
            id="url"
            type="url"
            dir="ltr"
            ref={focus('url')}
            value={draft ?? saved ?? DEFAULT_MOODLE_URL}
            onInput={(e) => {
              setDraft(e.currentTarget.value);
              setResult(undefined);
            }}
            aria-describedby="hint status"
            aria-invalid={result === 'invalid' || result === 'notHttps' || result === 'notCollege'}
          />
          <p id="hint" class="muted">
            {t('urlHint')}
          </p>
          <button type="submit" class="primary">
            {t('saveButton')}
          </button>
          {connected && (
            <>
              {' '}
              <button
                type="button"
                onClick={() => {
                  setDraft(undefined);
                  setResult(undefined);
                  setEditing(false);
                  focusNext('change');
                }}
              >
                {t('cancel')}
              </button>
            </>
          )}
        </form>
      )}
      <p
        id="status"
        role="status"
        class={error ? 'error' : setup.state === 'noAccess' ? 'notice' : undefined}
      >
        {error ?? (setup.state === 'noAccess' && t('accessMissing'))}
      </p>
      {connected && <CheckEvery />}
    </section>
  );
  const reminders = (
    <section class="card" key="reminders">
      <h2>{t('settingsReminders')}</h2>
      <Reminders />
      <GradeAlerts />
    </section>
  );
  const display = <Display key="display" />;
  const card = <Yedion key="yedion" access={yedion} plain={!closed || fresh} />;
  const welcome = (
    <section class="card" key="welcome">
      <p class="ok-mark">
        <Icon name="check" />
        {t('moodleConnected')}
      </p>
      <p>
        <a class="button primary" href="dashboard.html" target="_blank" ref={focus('open')}>
          {t('openDashboard')}
        </a>
      </p>
    </section>
  );
  return (
    <main class="settings">
      <h1>{t('settingsTitle')}</h1>
      {/* What people come to change is first; a missing connection comes before it. */}
      {!connected
        ? [moodle, reminders, display, card]
        : fresh && yedion === false
          ? [welcome, card, reminders, display, moodle]
          : [reminders, display, moodle, card]}
      <nav key="more" class="more" aria-label={t('moreLinks')}>
        <a class="button" href="dashboard.html#help" target="_blank">
          {t('helpAll')}
        </a>
        <a class="button" href="releases.html" target="_blank">
          {t('releasesTitle')}
        </a>
        <a class="button" href="licenses.txt" target="_blank">
          {t('license')}
        </a>
      </nav>
    </main>
  );
}
