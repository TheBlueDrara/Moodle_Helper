/** The parts shared by the popup and the dashboard. */
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { relativeTime } from '../lib/items';
import type { MoodleErrorCode } from '../lib/moodleClient';
import { t } from '../lib/page';
import { useSetup } from '../lib/useSetup';

const ERROR_KEYS: Record<MoodleErrorCode, string> = {
  NOT_LOGGED_IN: 'notLoggedIn',
  NO_PERMISSION: 'accessMissing',
  NETWORK: 'networkError',
  UNEXPECTED_SHAPE: 'unexpectedError',
};

/** Shows the page only once setup is done. */
export function Page({ children }: { children: (baseUrl: string) => ComponentChildren }) {
  const setup = useSetup();
  return (
    <main>
      <h1>{t('extName')}</h1>
      {setup.state === 'ready' && children(setup.baseUrl)}
      {(setup.state === 'unset' || setup.state === 'noAccess') && (
        <>
          <p>{t(setup.state === 'unset' ? 'setupNeeded' : 'accessMissing')}</p>
          <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
            {t('openSettings')}
          </button>
        </>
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
) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result: R | { ok: false; error: MoodleErrorCode } =
        await browser.runtime.sendMessage(message);
      setError(result.ok ? undefined : result.error);
      if (result.ok) setData(() => pick(result));
    } catch {
      setError('UNEXPECTED_SHAPE');
    }
    setLoading(false);
  }, [message, pick]);

  useEffect(() => {
    // Show saved data at once, unless fresh data somehow got there first.
    void read(baseUrl).then((saved) => setData((current) => current ?? saved));
    void refresh();
  }, [baseUrl, read, refresh]);

  return { data, error, loading, refresh };
}

export function ErrorNotice({ error, baseUrl }: { error: MoodleErrorCode; baseUrl: string }) {
  return (
    <div role="alert" class="notice">
      <p>{t(ERROR_KEYS[error])}</p>
      {error === 'NOT_LOGGED_IN' && (
        <a href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
          {t('openMoodle')}
        </a>
      )}
    </div>
  );
}

export function Footer(props: { fetchedAt?: number; loading: boolean; onRefresh: () => void }) {
  const { fetchedAt, loading, onRefresh } = props;
  const now = Date.now();
  return (
    <footer>
      <span>
        {fetchedAt !== undefined &&
          (now - fetchedAt < 60_000
            ? t('updatedNow')
            : `${t('updated')} ${relativeTime(fetchedAt, now, t('locale'))}`)}
      </span>
      <button type="button" disabled={loading} onClick={() => void onRefresh()}>
        {t(loading ? 'loading' : 'refresh')}
      </button>
    </footer>
  );
}
