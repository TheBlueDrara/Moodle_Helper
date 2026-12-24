import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { ErrorNotice, Header, Page, useMoodleData } from '../../components/Page';
import { withShortNames } from '../../lib/courseName';
import { isChecked } from '../../lib/moodle/changes';
import { t } from '../../lib/page';
import {
  courseOrder,
  displayOrder,
  isOpen,
  markFinished,
  readTracker,
  statusLabel,
  type Activity,
  type Tracker,
  type TrackerResult,
} from '../../lib/moodle/tracker';
import { CourseHead, useAsk } from './Ask';
import { Grade, GradePosts } from './GradePosts';
import { Needed } from './Needed';
import { Search } from './Search';
import { Tests, useYedion } from './Tests';
import { useWhatsNew, WhatsNew } from './WhatsNew';
import { WhatsNext } from './WhatsNext';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';
import type { Exam, Lesson, Saved } from '../../lib/yedion/schedule';
import type { TestsData } from '../../lib/yedion/yedion';

const COLUMNS = ['columnName', 'columnDue', 'columnStatus', 'columnGrade'];
const LABELS = {
  graded: ['statusGraded', 'ok'],
  submitted: ['statusSubmitted', 'info'],
  notSubmitted: ['statusNotSubmitted', 'warn'],
  pastDue: ['statusPastDue', 'bad'],
} as const;

function Status({ activity, now }: { activity: Activity; now: number }) {
  const label = statusLabel(activity, now);
  if (!label) return <>—</>;
  const [key, tone] = label === 'other' ? [undefined, 'neutral'] : LABELS[label];
  return (
    <span class={`label ${tone}`} title={activity.status} dir="auto">
      {key ? t(key) : activity.status}
    </span>
  );
}

type Course = Tracker['courses'][number];

const isPartial = (c: Course) =>
  !isChecked(c) || c.gradePostsFailed || !c.gradePosts || !c.marathons;

function Activities({ activities, now }: { activities: Activity[]; now: number }) {
  const format = new Intl.DateTimeFormat(t('locale'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <div class="scroll">
      <table>
        <thead>
          <tr>
            {COLUMNS.map((key) => (
              <th key={key} scope="col">
                {t(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {displayOrder(activities, now).map((a) => (
            <tr key={a.id}>
              <td>
                <a href={a.url} target="_blank" rel="noreferrer" dir="auto">
                  {a.title}
                </a>
                <span class="muted">{t(`type_${a.kind}`)}</span>
              </td>
              <td class="num" data-label={t('columnDue')}>
                <bdi>{a.due === undefined ? '—' : format.format(a.due)}</bdi>
              </td>
              <td data-label={t('columnStatus')}>
                <Status activity={a} now={now} />
              </td>
              <td class="num" data-label={t('columnGrade')}>
                <Grade grade={a.grade} max={a.max} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What a closed course row says, so nothing important hides inside it. */
function CourseInfo({ course, now }: { course: Course; now: number }) {
  if (course.failed) return <span class="label warn">{t('courseNotLoaded')}</span>;
  const { activities } = course;
  const pastDue = activities.filter((a) => !a.grade && statusLabel(a, now) === 'pastDue').length;
  const open = activities.filter((a) => isOpen(a, now));
  const next = Math.min(...open.map((a) => a.due ?? Infinity));
  return (
    <>
      {isPartial(course) && <span class="label warn">{t('courseNotChecked')}</span>}
      {pastDue > 0 && (
        <span class="label bad">
          {t('statusPastDue')}: <bdi>{pastDue}</bdi>
        </span>
      )}
      {open.length > 0 && (
        <span>
          {t('courseOpen')} <bdi>{open.length}</bdi>
          {next !== Infinity && (
            <>
              {' · '}
              {t('courseNextDue')}{' '}
              <bdi>
                {new Intl.DateTimeFormat(t('locale'), { day: 'numeric', month: 'short' }).format(
                  next,
                )}
              </bdi>
            </>
          )}
        </span>
      )}
      {!activities.length ? (
        <span>{t('courseEmpty')}</span>
      ) : (
        !pastDue && !open.length && <span>{t('courseNothingOpen')}</span>
      )}
    </>
  );
}

function CourseRow(props: { baseUrl: string; course: Course; asking: ReturnType<typeof useAsk> }) {
  const { baseUrl, course, asking } = props;
  const now = Date.now();
  return (
    <details>
      <summary>
        <h3 title={course.fullName}>
          <bdi>{course.name}</bdi>
        </h3>
        <span class="course-info">
          <CourseInfo course={course} now={now} />
        </span>
      </summary>
      <CourseHead
        baseUrl={baseUrl}
        course={{ id: course.id, name: course.fullName ?? course.name }}
        asking={asking}
      />
      {course.failed ? (
        <div class="notice">
          <p>{t('courseFailed')}</p>
        </div>
      ) : (
        <>
          {isPartial(course) && (
            <div class="notice">
              <p>{t('courseNotCheckedHint')}</p>
            </div>
          )}
          {course.activities.length > 0 ? (
            <Activities activities={course.activities} now={now} />
          ) : (
            <p>
              {t('courseTestsHint')} <a href="#tests">{t('tabTests')}</a>
            </p>
          )}
        </>
      )}
    </details>
  );
}

function CourseList(props: {
  baseUrl: string;
  courses?: Course[];
  loading: boolean;
  asking: ReturnType<typeof useAsk>;
}) {
  const { baseUrl, courses, loading, asking } = props;
  return (
    <section class="course-list card">
      <h2>
        {t('myCourses')}
        {courses && (
          <>
            {' '}
            (<bdi>{courses.length}</bdi>)
          </>
        )}
      </h2>
      {!courses && <p>{t(loading ? 'loading' : 'coursesNotLoaded')}</p>}
      {courses?.length === 0 && <p>{t('noCourses')}</p>}
      {courses &&
        courseOrder(courses, Date.now()).map((course) => (
          <CourseRow key={course.id} baseUrl={baseUrl} course={course} asking={asking} />
        ))}
    </section>
  );
}

const TABS = [
  ['next', 'whatsNext'],
  ['new', 'whatsNew'],
  ['courses', 'linkCourses'],
  ['tests', 'tabTests'],
] as const;
type Tab = (typeof TABS)[number][0];

const tabName = (tab: Tab) => t(TABS.find(([id]) => id === tab)![1]);
const hashTab = (): Tab => TABS.find(([id]) => location.hash === `#${id}`)?.[0] ?? 'next';

/** The tab in the address, so Back, reload and links work. */
function useTab() {
  const [nav, setNav] = useState({ tab: hashTab(), focus: false });
  useEffect(() => {
    const changed = () => {
      // A link inside a panel is about to be hidden with it: focus moves to the new panel.
      setNav({ tab: hashTab(), focus: !document.activeElement?.closest('.tabs') });
      scrollTo(0, 0);
    };
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, []);
  useLayoutEffect(() => {
    // Scrolling to the panel would push the header and alerts out of sight.
    if (nav.focus) document.getElementById(`panel-${nav.tab}`)!.focus({ preventScroll: true });
    document.title = `${tabName(nav.tab)} · ${t('extName')}`;
  }, [nav]);
  return nav.tab;
}

const loadedTracker = (result: Extract<TrackerResult, { ok: true }>) => result.tracker;

const loadedCache = (result: Extract<RefreshResult, { ok: true }>) => result.cache;

async function readUnreadable() {
  const saved = (await browser.storage.local.get(['lessons', 'exams', 'tests'])) as {
    lessons?: Saved<Lesson>;
    exams?: Saved<Exam>;
    tests?: TestsData;
  };
  return {
    next: !!(saved.lessons?.unreadable || saved.exams?.unreadable),
    tests: !!saved.tests?.unreadable,
  };
}

/** Problems whose details are in another tab. */
function Alerts({ tab, lines }: { tab: Tab; lines: (false | undefined | [string, Tab])[] }) {
  const shown = lines.filter((line) => !!line).filter(([, to]) => to !== tab);
  if (!shown.length) return null;
  return (
    <div class="alerts notice">
      {shown.map(([text, to]) => (
        <p key={text}>
          {t(text)}{' '}
          <a href={`#${to}`} aria-label={`${t('alertDetails')}: ${tabName(to)}`}>
            {t('alertDetails')}
          </a>
        </p>
      ))}
    </div>
  );
}

function Dashboard({ baseUrl }: { baseUrl: string }) {
  const {
    data: tracker,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'tracker', loadedTracker, readTracker);
  // The popup's homework list, for the next task. Its failure must not hide the rest, or the reverse.
  const tasks = useMoodleData(baseUrl, 'refresh', loadedCache, readCache);
  const asking = useAsk();
  const tab = useTab();
  const unreadable = useYedion(readUnreadable);
  const news = useWhatsNew(baseUrl, tracker, loading);
  // The dashboard shows the new grades, so their notification has done its job.
  useEffect(() => {
    void browser.notifications.getAll().then((open) => {
      for (const id of Object.keys(open)) {
        if (id.startsWith('grades:')) void browser.notifications.clear(id);
      }
    });
  }, []);
  const refreshAll = () => void Promise.all([refresh(), tasks.refresh()]);
  // For the screen only: `tracker` itself is what gets saved and compared.
  const shown = tracker && {
    ...tracker,
    courses: withShortNames(
      // An older list may not know a quiz that was added since. Both load together, within seconds.
      tasks.data && tasks.data.fetchedAt > tracker.fetchedAt - 600_000
        ? markFinished(tracker.courses, tasks.data)
        : tracker.courses,
      asking.known,
    ),
  };
  const rows = shown ? news.rows(shown) : [];
  const count = news.pending ? 0 : rows.length;
  const firstLoad = loading && !tracker?.courses.some((c) => c.changes);
  const panel = (id: Tab) => ({
    id: `panel-${id}`,
    class: 'panel',
    hidden: tab !== id,
    tabIndex: -1,
  });

  return (
    <>
      <Header
        fetchedAt={tracker?.fetchedAt}
        loading={loading || tasks.loading}
        onRefresh={refreshAll}
      />
      <nav class="tabs" aria-label={t('sections')}>
        {TABS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>
            {t(label)}
            {id === 'new' && count > 0 && (
              <>
                {' '}
                <span class="badge">{count > 99 ? '99+' : count}</span>
              </>
            )}
          </a>
        ))}
      </nav>
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!tracker} />}
      <Alerts
        tab={tab}
        lines={[
          tasks.error && tasks.error !== error && ['nextTaskFailed', 'next'],
          !firstLoad && tracker?.courses.some(isPartial) && ['alertPartial', 'courses'],
          unreadable?.access && unreadable.next && ['alertYedionNext', 'next'],
          unreadable?.access && unreadable.tests && ['alertYedionTests', 'tests'],
        ]}
      />
      {/* All stay mounted, so typed input, Undo and the ask panel survive a switch. */}
      <div {...panel('next')}>
        <WhatsNext
          baseUrl={baseUrl}
          tracker={shown}
          trackerLoading={loading}
          items={tasks.data?.items}
          tasksFetchedAt={tasks.data?.fetchedAt}
          tasksLoading={tasks.loading}
          tasksError={tasks.error}
        />
      </div>
      <div {...panel('new')}>
        <WhatsNew baseUrl={baseUrl} tracker={shown} rows={rows} news={news} />
      </div>
      <div {...panel('courses')}>
        <Search baseUrl={baseUrl} known={asking.known} />
        <CourseList baseUrl={baseUrl} courses={shown?.courses} loading={loading} asking={asking} />
      </div>
      <div {...panel('tests')}>
        <Tests />
        <GradePosts baseUrl={baseUrl} courses={shown?.courses} loading={loading} />
        <Needed />
      </div>
    </>
  );
}

export function App() {
  return <Page>{(baseUrl) => <Dashboard key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
