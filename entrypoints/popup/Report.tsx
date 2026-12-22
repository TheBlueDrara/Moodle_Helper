import { useCallback, useEffect, useState } from 'preact/hooks';
import { groupHomework, nextMeeting, relativeTime, type Item } from '../../lib/items';
import type { MoodleErrorCode } from '../../lib/moodleClient';
import { t } from '../../lib/page';
import { Courses, QuickLinks } from './Links';
import { readCache, type Cache, type RefreshResult } from '../../lib/refresh';

const ERROR_KEYS: Record<MoodleErrorCode, string> = {
  NOT_LOGGED_IN: 'notLoggedIn',
  NO_PERMISSION: 'accessMissing',
  NETWORK: 'networkError',
  UNEXPECTED_SHAPE: 'unexpectedError',
};

function Row({ item, now }: { item: Item; now: number }) {
  const locale = t('locale');
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(item.at);
  const running = item.kind === 'meeting' && item.at <= now;
  return (
    <li>
      <a href={item.url} target="_blank" rel="noreferrer">
        <span class="title" dir="auto">
          {item.title}
        </span>
        <span class="course" dir="auto">
          {item.course.name}
        </span>
        <span class="due">
          <time dateTime={new Date(item.at).toISOString()}>{date}</time>
          <strong>{running ? t('meetingNow') : relativeTime(item.at, now, locale)}</strong>
        </span>
      </a>
    </li>
  );
}

export function Report({ baseUrl }: { baseUrl: string }) {
  const [cache, setCache] = useState<Cache>();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result: RefreshResult = await browser.runtime.sendMessage('refresh');
      setError(result.ok ? undefined : result.error);
      if (result.ok) setCache(result.cache);
    } catch {
      setError('UNEXPECTED_SHAPE');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Show saved data at once, unless fresh data somehow got there first.
    void readCache(baseUrl).then((saved) => setCache((current) => current ?? saved));
    void refresh();
  }, [baseUrl, refresh]);

  const now = Date.now();
  const groups = cache && groupHomework(cache.items, now);
  const meeting = cache && nextMeeting(cache.items, now);
  const open =
    groups && (['overdue', 'today', 'week', 'later'] as const).filter((g) => groups[g].length);

  return (
    <>
      <QuickLinks baseUrl={baseUrl} cache={cache} />
      {error && (
        <div role="alert" class="notice">
          <p>{t(ERROR_KEYS[error])}</p>
          {error === 'NOT_LOGGED_IN' && (
            <a href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
              {t('openMoodle')}
            </a>
          )}
        </div>
      )}
      {!cache && loading && <p>{t('loading')}</p>}
      {open?.length === 0 && <p>{t('noHomework')}</p>}
      {groups &&
        open?.map((group) => (
          <section key={group} class={group}>
            <h2>{t(`group_${group}`)}</h2>
            <ul>
              {groups[group].map((item) => (
                <Row key={item.id} item={item} now={now} />
              ))}
            </ul>
          </section>
        ))}
      {meeting && (
        <section>
          <h2>{t('nextMeeting')}</h2>
          <ul>
            <Row item={meeting} now={now} />
          </ul>
        </section>
      )}
      {groups && groups.closed.length > 0 && (
        <details>
          <summary>
            {t('group_closed')} ({groups.closed.length})
          </summary>
          <ul>
            {groups.closed.map((item) => (
              <Row key={item.id} item={item} now={now} />
            ))}
          </ul>
        </details>
      )}
      {cache?.courses && cache.courses.length > 0 && (
        <Courses baseUrl={baseUrl} courses={cache.courses} />
      )}
      <footer>
        <span>
          {cache &&
            (now - cache.fetchedAt < 60_000
              ? t('updatedNow')
              : `${t('updated')} ${relativeTime(cache.fetchedAt, now, t('locale'))}`)}
        </span>
        <button type="button" disabled={loading} onClick={() => void refresh()}>
          {t(loading ? 'loading' : 'refresh')}
        </button>
      </footer>
    </>
  );
}
