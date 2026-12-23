import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_MOODLE_URL } from '../../lib/moodle/moodleUrl';
import { t } from '../../lib/page';
import { remindersEnabled, saveMoodleUrl, type SaveResult } from '../../lib/settings';
import { useSetup } from '../../lib/useSetup';

const ERROR_KEYS = {
  invalid: 'urlInvalid',
  notHttps: 'urlNotHttps',
  denied: 'accessDenied',
  failed: 'saveFailed',
} as const;

function Reminders() {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => void remindersEnabled().then(setEnabled), []);
  return (
    <>
      <label class="toggle">
        <input
          type="checkbox"
          aria-describedby="exam-hint"
          checked={enabled ?? true}
          disabled={enabled === undefined}
          onChange={(e) => {
            const reminders = e.currentTarget.checked;
            setEnabled(reminders);
            void browser.storage.local.set({ reminders });
          }}
        />
        {t('remindersLabel')}
      </label>
      <p id="exam-hint" class="muted">
        {t('examReminderHint')}
      </p>
    </>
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
            aria-invalid={result === 'invalid' || result === 'notHttps'}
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
      </section>
      <section class="card">
        <h2>{t('settingsReminders')}</h2>
        <Reminders />
      </section>
    </main>
  );
}
