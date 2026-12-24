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

function Reminders() {
  const [saved, setSaved] = useState<{ enabled: boolean; days: number }>();
  useEffect(() => {
    void Promise.all([remindersEnabled(), reminderDays()]).then(([enabled, days]) =>
      setSaved({ enabled, days }),
    );
  }, []);
  return (
    <>
      <label class="toggle">
        <input
          type="checkbox"
          aria-describedby="exam-hint"
          checked={saved?.enabled ?? true}
          disabled={!saved}
          onChange={(e) => {
            const reminders = e.currentTarget.checked;
            setSaved({ ...saved!, enabled: reminders });
            void browser.storage.local.set({ reminders });
          }}
        />
        {t('remindersLabel')}
      </label>
      <label class="toggle lead">
        {t('reminderLead')}
        <select
          value={String(saved?.days ?? 3)}
          disabled={!saved?.enabled}
          onChange={(e) => {
            const days = Number(e.currentTarget.value);
            setSaved({ ...saved!, days });
            void browser.storage.local.set({ reminderDays: days });
          }}
        >
          {REMINDER_DAYS.map((days) => (
            <option key={days} value={days}>
              {t(`reminderDays_${days}`)}
            </option>
          ))}
        </select>
      </label>
      <p id="exam-hint" class="muted">
        {t('examReminderHint')} {t('appealReminderHint')}
      </p>
    </>
  );
}

function CheckEvery() {
  const [minutes, setMinutes] = useState<number>();
  useEffect(() => void checkMinutes().then(setMinutes), []);
  return (
    <>
      <label class="toggle every">
        {t('checkEvery')}
        <select
          aria-describedby="every-hint"
          value={String(minutes ?? 30)}
          disabled={minutes === undefined}
          onChange={(e) => {
            const checkMinutes = Number(e.currentTarget.value);
            setMinutes(checkMinutes);
            void browser.storage.local.set({ checkMinutes });
          }}
        >
          {CHECK_MINUTES.map((value) => (
            <option key={value} value={value}>
              {t(`checkMinutes_${value}`)}
            </option>
          ))}
        </select>
      </label>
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
  useEffect(() => {
    void Promise.all([gradeAlertsEnabled(), lastGradeCheck()]).then(([on, at]) => {
      setEnabled(on);
      setCheckedAt(at);
    });
  }, []);
  return (
    <>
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
            void browser.storage.local.set({ gradeAlerts });
          }}
        />
        {t('gradeAlertsLabel')}
      </label>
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

const nothing = async () => ({});

/** Connecting, and the only place that disconnects and deletes. */
function Yedion() {
  const access = useYedion(nothing)?.access;
  const [asking, setAsking] = useState(false);
  // The button to focus once it is on screen: the one that was pressed is gone by then.
  const focusNext = useRef<string>(undefined);
  const focus = (id: string) => (element: HTMLElement | null) => {
    if (!element || focusNext.current !== id) return;
    focusNext.current = undefined;
    element.focus();
  };
  const cancel = () => {
    focusNext.current = 'disconnect';
    setAsking(false);
  };
  if (access === undefined) return null;
  return (
    <section class="card">
      <h2>{t('settingsYedion')}</h2>
      {access ? (
        <>
          <p>
            <span class="pill ok">✓ {t('yedionConnected')}</span>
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
                  focusNext.current = 'connect';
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
                focusNext.current = 'cancel';
                setAsking(true);
              }}
            >
              {t('testsDisconnect')}
            </button>
          )}
        </>
      ) : (
        <>
          <p>{t('testsConnectHint')}</p>
          <button type="button" class="primary" ref={focus('connect')} onClick={requestYedion}>
            {t('testsConnect')}
          </button>
        </>
      )}
    </section>
  );
}

export function Options() {
  const setup = useSetup();
  const [draft, setDraft] = useState<string>();
  const [result, setResult] = useState<SaveResult | 'failed'>();
  const saved = 'baseUrl' in setup ? setup.baseUrl : undefined;

  const submit = (event: Event) => {
    event.preventDefault();
    saveMoodleUrl(draft ?? saved ?? DEFAULT_MOODLE_URL).then(
      (next) => {
        setResult(next);
        if (next === 'saved') setDraft(undefined);
      },
      () => setResult('failed'),
    );
  };

  if (setup.state === 'loading') return null;
  const error = result && result !== 'saved' ? t(ERROR_KEYS[result]) : undefined;
  return (
    <main>
      <h1>{t('settingsTitle')}</h1>
      <section class="card">
        <h2>{t('settingsConnection')}</h2>
        <form onSubmit={submit} noValidate>
          <label for="url">{t('urlLabel')}</label>
          <input
            id="url"
            type="url"
            dir="ltr"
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
        </form>
        <p
          id="status"
          role="status"
          class={
            error
              ? 'error'
              : setup.state === 'ready'
                ? 'ok'
                : setup.state === 'noAccess'
                  ? 'notice'
                  : undefined
          }
        >
          {error ??
            (setup.state === 'ready' && (
              <>
                <span aria-hidden="true">✓ </span>
                {t('accessGranted')} <bdi>{setup.baseUrl}</bdi>
              </>
            ))}
          {!error && setup.state === 'noAccess' && t('accessMissing')}
        </p>
        {setup.state === 'ready' && <CheckEvery />}
      </section>
      <Yedion />
      <section class="card">
        <h2>{t('settingsReminders')}</h2>
        <Reminders />
        <GradeAlerts />
      </section>
    </main>
  );
}
