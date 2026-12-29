import { CourseMark } from '../../components/CourseMark';
import { Icon, Onward } from '../../components/Icon';
import { useCallback, useState } from 'preact/hooks';
import {
  ChangeLink,
  ErrorNotice,
  Header,
  OpenSettings,
  OwnMark,
  Skeleton,
  useMoodleData,
} from '../../components/Page';
import { colorClass, readCourseColors } from '../../lib/courseColor';
import {
  knownCourses,
  onlyNamesCourse,
  shortCourseName,
  withShortNames,
} from '../../lib/courseName';
import { dayAndTime, dayWords, israelDay } from '../../lib/israelTime';
import {
  dueSoon,
  groupHomework,
  nextMeeting,
  relativeTime,
  type Item,
} from '../../lib/moodle/items';
import { changeOn } from '../../lib/moodle/lessonChange';
import { readSearchList } from '../../lib/moodle/search';
import { readTracker } from '../../lib/moodle/tracker';
import { ownDay, ownItems, readOwn } from '../../lib/ownTasks';
import { t } from '../../lib/page';
import { useYedion } from '../../lib/useYedion';
import { joinUrl } from '../../lib/zoomLink';
import type { Exam, Lesson, Saved } from '../../lib/yedion/schedule';
import { useCourseFilter } from './CourseFilter';
import { Courses, DashboardLink, QuickLinks } from './Links';
import { Next } from './Next';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';

type Colors = Record<number, number>;

const DAY = 86_400_000;

/** How long is left, or how late it is. */
function TimeLeft({ item, now }: { item: Item; now: number }) {
  // An own task has no hour: days only.
  const words = item.own
    ? dayWords(item.at, now, t('locale')).day
    : relativeTime(item.at, now, t('locale'));
  const left = <bdi>{words}</bdi>;
  if (item.kind === 'meeting') {
    if (item.at <= now) return <span class="pill now-on">{t('meetingNow')}</span>;
  } else if (item.at < now) {
    if (item.actionable)
      return (
        <span class="pill bad">
          <Icon name="circle-alert" />
          {left}
        </span>
      );
  } else if (dueSoon(item.at, now))
    return (
      <span class="pill warn">
        <Icon name="clock" />
        {left}
      </span>
    );
  return <span class="rel">{left}</span>;
}

/** `course`: its short name. The full one is the tooltip. */
function Row(props: { item: Item; course: string; colors: Colors; now: number }) {
  const { item, course, colors, now } = props;
  const date = item.own ? ownDay(item.at, now) : dayAndTime(item.at, t('locale'));
  const colour = colorClass(colors, item.course.id);
  const short = item.kind === 'meeting' && onlyNamesCourse(item.title, course);
  return (
    <li>
      <a
        class={`item ${colour}`}
        href={item.kind === 'meeting' ? joinUrl(item.url) : item.url}
        title={short ? item.title : item.course.name}
        target="_blank"
        rel="noreferrer"
      >
        <b>
          {short && <CourseMark colour={colour} />}
          <bdi>{short ? course : item.title}</bdi>
        </b>
        <TimeLeft item={item} now={now} />
        <span class="muted">
          {item.own && (
            <>
              <OwnMark /> ·{' '}
            </>
          )}
          {!short && (
            <>
              <CourseMark colour={colour} />
              <bdi>{course}</bdi> ·{' '}
            </>
          )}
          <time dateTime={new Date(item.at).toISOString()}>{date}</time>
        </span>
      </a>
    </li>
  );
}

const refreshedCache = (result: Extract<RefreshResult, { ok: true }>) => result.cache;

function OpenPanel() {
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    try {
      // Nothing may be awaited before this call, or the click no longer counts.
      await browser.sidePanel.open({ windowId: browser.windows.WINDOW_ID_CURRENT });
      window.close();
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <button type="button" class="open-panel" onClick={() => void open()}>
        {t('openPanel')}
      </button>
      {failed && (
        <p role="alert" class="notice">
          {t('openPanelFailed')}
        </p>
      )}
    </>
  );
}

export function Report({ baseUrl, panel }: { baseUrl: string; panel?: boolean }) {
  const {
    data: cache,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'refresh', refreshedCache, readCache, panel);

  // The colours and names are saved by the same refresh as the list, which never waits for them.
  const saved = useYedion(
    useCallback(async () => {
      const yedion = (await browser.storage.local.get(['lessons', 'exams'])) as {
        lessons?: Saved<Lesson>;
        exams?: Saved<Exam>;
      };
      return {
        ...yedion,
        tracker: await readTracker(baseUrl),
        own: await readOwn(baseUrl),
        colors: await readCourseColors(baseUrl),
        known: await knownCourses(),
        files: (await readSearchList(baseUrl))?.courses,
      };
    }, [baseUrl]),
  );
  const look: { colors: Colors; known: string[] } = saved ?? { colors: {}, known: [] };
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
  const mine = ownItems(saved?.own ?? []);
  // A course that is not in the list gets its short name too, as on the dashboard.
  for (const { course } of [...(cache?.items ?? []), ...mine]) {
    if (!names.has(course.id)) names.set(course.id, shortCourseName(course.name, look.known));
  }
  // Own tasks are listed also with no saved homework.
  const items = (cache || mine.length > 0) && [...(cache?.items ?? []), ...mine];
  const all = items ? groupHomework(items, now) : undefined;
  const filter = useCourseFilter(
    all ? [...all.overdue, ...all.today, ...all.week, ...all.later] : [],
    names,
    now,
  );
  const groups = all && {
    overdue: all.overdue.filter((item) => !item.own && filter.shown(item)),
    ownLate: all.overdue.filter((item) => item.own && filter.shown(item)),
    today: all.today.filter(filter.shown),
    week: all.week.filter(filter.shown),
    later: all.later.filter(filter.shown),
    closed: all.closed.filter(filter.shown),
  };
  const meeting = cache && nextMeeting(cache.items, now);
  const change =
    meeting &&
    changeOn(
      saved?.tracker?.courses.find((c) => c.id === meeting.course.id)?.posts,
      israelDay(meeting.at),
      baseUrl,
    );
  const open =
    groups &&
    (['overdue', 'ownLate', 'today', 'week', 'later'] as const).filter((g) => groups[g].length);
  const sections = (wanted: NonNullable<typeof open>) =>
    groups &&
    wanted
      .filter((group) => groups[group].length)
      .map((group) => (
        <section key={group} class={group}>
          <h2 class={group === 'overdue' || group === 'ownLate' ? 'late' : undefined}>
            {t(`group_${group}`)}
          </h2>
          {rows(groups[group])}
        </section>
      ));

  return (
    <>
      <Header fetchedAt={cache?.fetchedAt} loading={loading} onRefresh={refresh} />
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!cache} />}
      {!cache && loading && <Skeleton />}
      {filter.line}
      {/* "None" is said only of a list that was read, worked and is under a day old. */}
      {open?.length === 0 &&
        (cache && !error && now - cache.fetchedAt < DAY ? (
          <p>{t('noOpenHomework')}</p>
        ) : (
          !loading && <p>{t('tasksUnknown')}</p>
        ))}
      {sections(['overdue', 'ownLate', 'today', 'week'])}
      {saved?.access && (
        <Next
          baseUrl={baseUrl}
          saved={saved}
          items={cache?.items}
          itemsAt={cache?.fetchedAt}
          courses={courses}
          now={now}
          meetingRow={(item) => rows([item])}
        />
      )}
      {/* Without מידע-נט, the next Zoom meeting is all there is. */}
      {saved && !saved.access && meeting && (
        <section>
          <h2>{t('nextMeeting')}</h2>
          {rows([meeting])}
          {change && (
            <p class="change-line">
              <ChangeLink change={change} />
            </p>
          )}
        </section>
      )}
      {saved && !saved.access && (
        <p class="muted">
          <a href={`${browser.runtime.getURL('/dashboard.html')}#week`} target="_blank">
            <Onward text={t('connectLine')} />
          </a>
        </p>
      )}
      {sections(['later'])}
      {groups && groups.closed.length > 0 && (
        <details>
          <summary>
            {t('group_closed')} ({groups.closed.length})
          </summary>
          {rows(groups.closed)}
        </details>
      )}
      <DashboardLink />
      {!panel && (
        <>
          <OpenPanel />
          <QuickLinks baseUrl={baseUrl} cache={cache} />
          {courses.length > 0 && (
            <Courses baseUrl={baseUrl} courses={courses} colors={look.colors} />
          )}
          {/* The notice for a missing permission has its own way there. */}
          {error !== 'NO_PERMISSION' && <OpenSettings quiet />}
        </>
      )}
    </>
  );
}
