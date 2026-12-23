import { ErrorNotice, Header, useMoodleData } from '../../components/Page';
import { groupHomework, nextMeeting, relativeTime, type Item } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import { Courses, QuickLinks } from './Links';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';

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
      <a class="row" href={item.url} target="_blank" rel="noreferrer">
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

const refreshedCache = (result: Extract<RefreshResult, { ok: true }>) => result.cache;

export function Report({ baseUrl }: { baseUrl: string }) {
  const {
    data: cache,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'refresh', refreshedCache, readCache);

  const now = Date.now();
  const groups = cache && groupHomework(cache.items, now);
  const meeting = cache && nextMeeting(cache.items, now);
  const open =
    groups && (['overdue', 'today', 'week', 'later'] as const).filter((g) => groups[g].length);

  return (
    <>
      <Header fetchedAt={cache?.fetchedAt} loading={loading} onRefresh={refresh} />
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!cache} />}
      {!cache && loading && <p>{t('loading')}</p>}
      {open?.length === 0 && <p>{t('noHomework')}</p>}
      {groups &&
        open?.map((group) => (
          <section key={group} class={`card ${group}`}>
            <h2>{t(`group_${group}`)}</h2>
            <ul>
              {groups[group].map((item) => (
                <Row key={item.id} item={item} now={now} />
              ))}
            </ul>
          </section>
        ))}
      {meeting && (
        <section class="card">
          <h2>{t('nextMeeting')}</h2>
          <ul>
            <Row item={meeting} now={now} />
          </ul>
        </section>
      )}
      {groups && groups.closed.length > 0 && (
        <details class="card">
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
      <QuickLinks baseUrl={baseUrl} cache={cache} />
      {cache?.courses && cache.courses.length > 0 && (
        <Courses baseUrl={baseUrl} courses={cache.courses} />
      )}
    </>
  );
}
