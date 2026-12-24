import { useEffect, useState } from 'preact/hooks';
import { ErrorNotice, Header, useMoodleData } from '../../components/Page';
import { colorClass, readCourseColors } from '../../lib/courseColor';
import { knownCourses, withShortNames } from '../../lib/courseName';
import { israelDate } from '../../lib/israelTime';
import {
  dueSoon,
  groupHomework,
  nextMeeting,
  relativeTime,
  type Item,
} from '../../lib/moodle/items';
import { t } from '../../lib/page';
import { Courses, QuickLinks } from './Links';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';

type Colors = Record<number, number>;

/** How long is left, or how late it is. */
function TimeLeft({ item, now }: { item: Item; now: number }) {
  const left = <bdi>{relativeTime(item.at, now, t('locale'))}</bdi>;
  if (item.kind === 'meeting') {
    if (item.at <= now) return <span class="pill now-on">{t('meetingNow')}</span>;
  } else if (item.at < now) {
    if (item.actionable) return <span class="pill bad">! {left}</span>;
  } else if (dueSoon(item.at, now)) return <span class="pill warn">◷ {left}</span>;
  return <span class="rel">{left}</span>;
}

/** `course`: its short name. The full one is the tooltip. */
function Row(props: { item: Item; course: string; colors: Colors; now: number }) {
  const { item, course, colors, now } = props;
  const date = israelDate(item.at, t('locale'), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <li>
      <a
        class={`item ${colorClass(colors, item.course.id)}`}
        href={item.url}
        title={item.course.name}
        target="_blank"
        rel="noreferrer"
      >
        <b>
          <bdi>{item.title}</bdi>
        </b>
        <TimeLeft item={item} now={now} />
        <span class="muted">
          <bdi>{course}</bdi> · <time dateTime={new Date(item.at).toISOString()}>{date}</time>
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

  // Saved by the same refresh as the list, which never waits for them.
  const [look, setLook] = useState<{ colors: Colors; known: string[] }>({ colors: {}, known: [] });
  useEffect(() => {
    let active = true;
    void Promise.all([readCourseColors(baseUrl), knownCourses()]).then(([colors, known]) => {
      if (active) setLook({ colors, known });
    });
    return () => {
      active = false;
    };
  }, [baseUrl, cache]);
  const courses = withShortNames(cache?.courses ?? [], look.known);
  const names = new Map(courses.map((c) => [c.id, c.name]));

  const now = Date.now();
  const rows = (items: Item[]) => (
    <ul>
      {items.map((item) => (
        <Row
          key={item.id}
          item={item}
          course={names.get(item.course.id) ?? item.course.name}
          colors={look.colors}
          now={now}
        />
      ))}
    </ul>
  );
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
          <section key={group} class={group}>
            <h2 class={group === 'overdue' ? 'late' : undefined}>{t(`group_${group}`)}</h2>
            {rows(groups[group])}
          </section>
        ))}
      {meeting && (
        <section>
          <h2>{t('nextMeeting')}</h2>
          {rows([meeting])}
        </section>
      )}
      {groups && groups.closed.length > 0 && (
        <details>
          <summary>
            {t('group_closed')} ({groups.closed.length})
          </summary>
          {rows(groups.closed)}
        </details>
      )}
      <QuickLinks baseUrl={baseUrl} cache={cache} />
      {courses.length > 0 && <Courses baseUrl={baseUrl} courses={courses} colors={look.colors} />}
    </>
  );
}
