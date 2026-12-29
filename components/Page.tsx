/** The parts shared by the popup and the dashboard. */
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useErrorBoundary, useRef, useState } from 'preact/hooks';
import { relativeTime } from '../lib/moodle/items';
import type { MoodleErrorCode } from '../lib/moodle/moodleClient';
import { t } from '../lib/page';
import type { Change } from '../lib/moodle/lessonChange';
import { RELOADABLE } from '../lib/reloadable';
import { checkMinutes } from '../lib/settings';
import { useBroken } from '../lib/useBroken';
import { useSetup } from '../lib/useSetup';
import { Icon } from './Icon';

const ERROR_KEYS: Record<MoodleErrorCode, string> = {
  NOT_LOGGED_IN: 'notLoggedIn',
  NO_PERMISSION: 'accessMissing',
  NETWORK: 'networkError',
  UNEXPECTED_SHAPE: 'unexpectedError',
};

/** A post says a lesson's schedule changed. `short`: the top line's mark. */
export function ChangeLink({ change, short }: { change: Change; short?: boolean }) {
  return (
    <a
      class={short ? 'changed' : 'changed pill warn'}
      href={change.url}
      title={change.title}
      aria-label={`${t('lessonChange')}: ${change.title}`}
      target="_blank"
      rel="noreferrer"
    >
      {short ? <span class="pill warn">{t('lessonChangeShort')}</span> : t('lessonChange')}
    </a>
  );
}

/** On every screen where an own task is shown, so it never looks like Moodle's. */
export const OwnMark = () => (
  <span class="pill plain">
    <Icon name="pencil" />
    {t('ownMark')}
  </span>
);

/** `quiet`: the small way there on a page that is already set up. */
export function OpenSettings({ primary, quiet }: { primary?: boolean; quiet?: boolean }) {
  return (
    <button
      type="button"
      class={primary ? 'primary' : quiet ? 'quiet' : undefined}
      onClick={() => void browser.runtime.openOptionsPage()}
    >
      {t(quiet ? 'settingsPageTitle' : 'openSettings')}
    </button>
  );
}

/** Shows the page only once setup is done. The page then brings its own `Header`. */
export function Page({ children }: { children: (baseUrl: string) => ComponentChildren }) {
  const [broken] = useErrorBoundary((error) => console.error('The page broke', error));
  return broken ? <Broken /> : <Ready>{children}</Ready>;
}

/** Saved data that can't be shown must not leave the page blank for ever. */
function Broken() {
  return (
    <main>
      <Header />
      <div role="alert" class="card">
        <p>
          <strong>{t('brokenTitle')}</strong>
        </p>
        <p>{t('brokenKept')}</p>
        <button
          type="button"
          class="primary"
          onClick={() =>
            void browser.storage.local.remove(RELOADABLE).then(() => location.reload())
          }
        >
          {t('brokenReload')}
        </button>
      </div>
    </main>
  );
}

function Ready({ children }: { children: (baseUrl: string) => ComponentChildren }) {
  const setup = useSetup();
  return (
    <main>
      {setup.state === 'ready' ? children(setup.baseUrl) : <Header />}
      {(setup.state === 'unset' || setup.state === 'noAccess') && (
        <div class={setup.state === 'unset' ? 'card' : 'notice'}>
          <p>{t(setup.state === 'unset' ? 'setupNeeded' : 'accessMissing')}</p>
          <OpenSettings primary />
        </div>
      )}
    </main>
  );
}

/**
 * Saved data at once, then fresh data from the worker.
 * `pick` and `read` must be stable functions, or every render loads again.
 */
export function useMoodleData<R extends { ok: true }, T>(
  baseUrl: string,
  message: 'refresh' | 'tracker',
  pick: (result: R) => T,
  read: (baseUrl: string) => Promise<T | undefined>,
  /** For a page that stays open: follows the saved `cache` and refreshes by itself. */
  live?: boolean,
) {
  const [data, setData] = useState<T>();
  const broke = useBroken();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(true);

  // When a refresh was last tried, not when one worked: a failure waits its turn too.
  const attempted = useRef(0);

  /** `quiet`: nobody pressed, so nothing on screen says it is loading. */
  const refresh = useCallback(
    async (quiet?: boolean) => {
      let worked = false;
      attempted.current = Date.now();
      if (!quiet) setLoading(true);
      try {
        const result: R | { ok: false; error: MoodleErrorCode } =
          await browser.runtime.sendMessage(message);
        setError(result.ok ? undefined : result.error);
        worked = result.ok;
        if (result.ok) setData(() => pick(result));
      } catch {
        setError('UNEXPECTED_SHAPE');
      }
      setLoading(false);
      return worked;
    },
    [message, pick],
  );

  useEffect(() => {
    // Show saved data at once, unless fresh data somehow got there first.
    void read(baseUrl).then((saved) => setData((current) => current ?? saved), broke);
    void refresh();
  }, [baseUrl, read, refresh, broke]);

  // Longer than the worker's own period, so that it goes first.
  const wait = useRef(35 * 60_000);
  const [, setMinute] = useState(0);
  useEffect(() => {
    if (!live) return;
    const readWait = () =>
      void checkMinutes().then((minutes) => (wait.current = (minutes + 5) * 60_000));
    readWait();
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area !== 'local') return;
      if (changes.checkMinutes) readWait();
      if (!changes.cache) return;
      attempted.current = Date.now();
      void read(baseUrl).then((saved) => {
        if (!saved) return;
        setData(() => saved);
        setError(undefined);
      });
    };
    browser.storage.onChanged.addListener(changed);
    const timer = setInterval(() => {
      setMinute((n) => n + 1);
      if (Date.now() - attempted.current >= wait.current) void refresh(true);
    }, 60_000);
    return () => {
      clearInterval(timer);
      browser.storage.onChanged.removeListener(changed);
    };
  }, [live, baseUrl, read, refresh]);

  return { data, error, loading, refresh };
}

export const Skeleton = () => (
  <div class="skeleton">
    <span class="sr">{t('loading')}</span>
    <div />
    <div />
    <div />
  </div>
);

/** `saved`: older data is shown under the notice. */
export function ErrorNotice(props: { error: MoodleErrorCode; baseUrl: string; saved: boolean }) {
  const { error, baseUrl, saved } = props;
  return (
    <div role="alert" class="notice">
      <p>
        <strong>{t(ERROR_KEYS[error])}</strong>
      </p>
      {saved && <p>{t('savedData')}</p>}
      {error === 'NOT_LOGGED_IN' && (
        <a class="button" href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
          {t('openMoodle')}
        </a>
      )}
      {error === 'NO_PERMISSION' && <OpenSettings />}
    </div>
  );
}

/** The title, with the update time and Refresh when there is something to refresh. */
export function Header(props: {
  fetchedAt?: number;
  loading?: boolean;
  /** Resolves to whether everything was loaded. */
  onRefresh?: () => Promise<boolean>;
  /** Everything was just marked as seen. */
  marked?: boolean;
  children?: ComponentChildren;
  /** After the refresh button. */
  end?: ComponentChildren;
}) {
  const { fetchedAt, loading, onRefresh, marked, children, end } = props;
  const now = Date.now();
  // Said where the time stands, for 3 seconds. A refresh that failed has its notice instead.
  const [said, setSaid] = useState<string>();
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(undefined), 3000);
    return () => clearTimeout(timer);
  }, [said]);
  // It takes back only its own words: news from a refresh ends `marked` as that refresh is announced.
  useEffect(
    () => setSaid((s) => (marked ? 'newSeenDone' : s === 'newSeenDone' ? undefined : s)),
    [marked],
  );
  return (
    <header>
      <h1>
        <img src="/icon/48.png" width="20" height="20" alt="" />
        {t('extName')}
      </h1>
      {onRefresh && (
        <>
          <span class="muted update">
            {!said &&
              fetchedAt !== undefined &&
              (now - fetchedAt < 60_000
                ? t('updatedNow')
                : `${t('updated')} ${relativeTime(fetchedAt, now, t('locale'))}`)}
            {/* Always there, or a screen reader misses the first words put in it. */}
            <span role="status" class="said">
              {said && (
                <>
                  <Icon name="check" />
                  {t(said)}
                </>
              )}
            </span>
          </span>
          {children}
          <button
            type="button"
            class="refresh"
            // Not `disabled`, which would lose the focus.
            aria-disabled={loading}
            aria-label={loading ? t('loading') : undefined}
            onClick={() => {
              if (loading) return;
              setSaid(undefined);
              void onRefresh().then((worked) => worked && setSaid('updatedNow'));
            }}
          >
            <span>{t('refresh')}</span>
          </button>
          {end}
        </>
      )}
    </header>
  );
}
