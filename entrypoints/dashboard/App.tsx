import { useCallback, useEffect, useLayoutEffect, useState } from 'preact/hooks';
import {
  ChangeLink,
  ErrorNotice,
  Header,
  OpenSettings,
  Page,
  useMoodleData,
} from '../../components/Page';
import { readCourseColors } from '../../lib/courseColor';
import { readHidden, readPack } from '../../lib/pack';
import { knownCourses, withShortNames } from '../../lib/courseName';
import { dayWords } from '../../lib/israelTime';
import { isChecked } from '../../lib/moodle/changes';
import { relativeTime } from '../../lib/moodle/items';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';
import { markFinished, readTracker, type TrackerResult } from '../../lib/moodle/tracker';
import { t } from '../../lib/page';
import { buildTabs, eventToday, TESTS_VIEWS, type TestsView } from '../../lib/tabs';
import { useYedion } from '../../lib/useYedion';
import type { Asked } from '../../lib/yedion/ask';
import { examMark, type Exam, type Lesson, type Saved } from '../../lib/yedion/schedule';
import { readScores } from '../../lib/yedion/score';
import type { TestsData } from '../../lib/yedion/yedion';
import { useAsk } from './Ask';
import { Calendar } from './Calendar';
import { Files } from './Files';
import { clock, colorClass, CourseLink, fullDate, type Look } from './parts';
import { Posts, TOPICS, type Filter } from './Posts';
import { useSearchList } from './Search';
import { Tasks } from './Tasks';
import { Tests } from './Tests';
import { useSeen } from './useSeen';
import { Week } from './Week';

const TABS = [
  ['tasks', 'tabTasks'],
  ['posts', 'tabPosts'],
  ['tests', 'tabTests'],
  ['files', 'tabFiles'],
  ['week', 'tabWeek'],
] as const;
type TabId = (typeof TABS)[number][0];

/** Addresses of the earlier tabs. */
const OLD: Record<string, TabId> = { next: 'tasks', courses: 'tasks', new: 'posts' };

const tabName = (tab: TabId) => t(TABS.find(([id]) => id === tab)![1]);

function address(): { tab: TabId; topic: Filter; view: TestsView } {
  // The part after the slash is a filter of that tab.
  const [hash = '', filter] = location.hash.slice(1).split('/');
  return {
    tab: TABS.find(([id]) => id === (OLD[hash] ?? hash))?.[0] ?? 'tasks',
    topic: TOPICS.find(([id]) => id === filter)?.[0] ?? 'all',
    view: TESTS_VIEWS.find((id) => id === filter) ?? 'all',
  };
}

/** The tab and the topic are in the address, so Back, reload and links work. */
function useAddress() {
  // `moved`: the tab was changed here, so the next one opens softly.
  const [nav, setNav] = useState({ ...address(), focus: false, moved: false });
  useEffect(() => {
    let tab = address().tab;
    const changed = () => {
      const next = address();
      // Another topic of the same tab: the focus and the scroll stay where they are.
      if (next.tab === tab) return setNav(({ moved }) => ({ ...next, focus: false, moved }));
      tab = next.tab;
      // A link inside a panel is about to be hidden with it: focus moves to the new panel.
      setNav({ ...next, focus: !document.activeElement?.closest('.tabs'), moved: true });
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
  return nav;
}

const loadedTracker = (result: Extract<TrackerResult, { ok: true }>) => result.tracker;

const loadedCache = (result: Extract<RefreshResult, { ok: true }>) => result.cache;

async function readSaved(baseUrl: string) {
  const saved = (await browser.storage.local.get(['lessons', 'exams', 'tests', 'askSent'])) as {
    lessons?: Saved<Lesson>;
    exams?: Saved<Exam>;
    tests?: TestsData;
    askSent?: Asked;
  };
  return {
    ...saved,
    scores: await readScores(),
    known: await knownCourses(),
    colors: await readCourseColors(baseUrl),
    pack: await readPack(baseUrl),
    hidden: await readHidden(baseUrl),
  };
}

/** The one line above the tabs: what comes next. */
function Line(props: {
  look: Look;
  line: ReturnType<typeof buildTabs>['line'];
  now: number;
  loading: boolean;
  /** Lessons are saved and may be shown. */
  lessons: boolean;
  /** מידע-נט is connected, and this was never read from it. */
  missing: { lesson: boolean; exam: boolean };
}) {
  const { look, line, now, loading, lessons, missing } = props;
  const { task, late, lesson, exam } = line;
  const day = (at: number) => dayWords(at, now, t('locale')).day;
  /** The colour and the words of what comes next. */
  const found = (
    it: { course?: { id: number; name: string }; name: string },
    when: string,
    what?: preact.ComponentChildren,
  ) => (
    <>
      <span class={`dot ${colorClass(look, it.course)}`} />
      <span class="txt">
        <b>{when}</b> · <bdi>{it.course?.name ?? it.name}</bdi>
        {what}
      </span>
    </>
  );
  const item = (
    hash: TabId | 'tests/exams',
    kind: string,
    it: Parameters<typeof found>[0] | undefined,
    when?: string,
    what?: preact.ComponentChildren,
    mark?: preact.ComponentChildren,
  ) =>
    it && (
      <a href={`#${hash}`}>
        <span class="muted">{kind}</span>
        {found(it, when!, what)}
        {mark}
      </a>
    );
  const lessonItem = () => {
    // Without a timetable, a meeting is all we know of.
    const kind = t(lesson?.entry.zoom && !lessons ? 'lineZoom' : 'lineLesson');
    const when =
      lesson &&
      (lesson.entry.running
        ? t('meetingNow')
        : `${day(lesson.entry.start)}, ${clock(lesson.entry.start)}`);
    const where =
      lesson && then(lesson.entry.room || (lesson.entry.zoom && lessons ? 'Zoom' : ''), 'room');
    const change = lesson?.entry.change;
    if (!change) return item('week', kind, lesson, when, where);
    // Two links side by side, as with the late mark.
    return (
      <div>
        <span class="muted">{kind}</span>
        <ChangeLink change={change} short />
        <a href="#week">{found(lesson!, when!, where)}</a>
      </div>
    );
  };
  const mark = exam && examMark(exam.entry.exam, now);
  const then = (text: string, kind?: string) =>
    text && (
      <>
        , <bdi class={kind}>{text}</bdi>
      </>
    );
  const notLoaded = (hash: TabId | 'tests/exams', kind: string) => (
    <a href={`#${hash}`}>
      <span class="muted">{t(kind)}</span>
      <span class="txt">
        <b>{t('lineMissing')}</b>
      </span>
    </a>
  );
  return (
    <nav class="now" aria-label={t('lineLabel')}>
      {loading ? (
        ['type_assign', 'lineLesson', 'columnTest'].map((key) => (
          <span key={key} class="muted">
            {t(key)}: {t('loading')}
          </span>
        ))
      ) : (
        <>
          {(task || late > 0) && (
            // Two links side by side: the late work is in the tab, the next task in Moodle.
            <div>
              <span class="muted">{t('type_assign')}</span>
              {late > 0 && (
                <a href="#tasks" class="late">
                  <span class="pill bad">
                    ! <bdi>{late}</bdi> {t('lineOverdue')}
                  </span>
                </a>
              )}
              {task && (
                <a href={task.entry.url} title={task.entry.title} target="_blank" rel="noreferrer">
                  {found(
                    task,
                    relativeTime(task.entry.due!, now, t('locale')),
                    then(task.entry.title),
                  )}
                </a>
              )}
            </div>
          )}
          {missing.lesson && !lesson ? notLoaded('week', 'lineLesson') : lessonItem()}
          {missing.exam
            ? notLoaded('tests/exams', 'columnTest')
            : item(
                'tests/exams',
                t('columnTest'),
                exam,
                exam &&
                  `${day(exam.entry.exam.start)}${exam.entry.exam.timed ? `, ${clock(exam.entry.exam.start)}` : ''}`,
                undefined,
                mark && <span class="pill warn">{t(mark)}</span>,
              )}
        </>
      )}
    </nav>
  );
}

function Dashboard({ baseUrl }: { baseUrl: string }) {
  const {
    data: tracker,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'tracker', loadedTracker, readTracker);
  // The homework list. Its failure must not hide the rest, or the reverse.
  const tasks = useMoodleData(baseUrl, 'refresh', loadedCache, readCache);
  const saved = useYedion(useCallback(() => readSaved(baseUrl), [baseUrl]));
  const asking = useAsk(saved);
  const files = useSearchList(baseUrl);
  const { tab, topic, view, moved } = useAddress();
  // A tab left open overnight must not still say "tomorrow".
  const [, setShown] = useState(0);
  useEffect(() => {
    const shown = () => setShown((n) => n + 1);
    document.addEventListener('visibilitychange', shown);
    return () => document.removeEventListener('visibilitychange', shown);
  }, []);
  // The dashboard shows the new grades, so their notification has done its job.
  useEffect(() => {
    void browser.notifications.getAll().then((open) => {
      for (const id of Object.keys(open)) {
        if (id.startsWith('grades:')) void browser.notifications.clear(id);
      }
    });
  }, []);
  // The file list is one request per course: only once someone looks at the files.
  const loadFiles = files.load;
  useEffect(() => {
    if (tab === 'files') void loadFiles(false);
  }, [tab, loadFiles]);
  const refreshAll = () =>
    Promise.all([refresh(), tasks.refresh()]).then((worked) => worked.every(Boolean));

  const now = Date.now();
  const known = saved?.known ?? [];
  // For the screen only: `tracker` itself is what gets saved and compared.
  const shown = tracker && {
    ...tracker,
    courses: withShortNames(
      // An older list may not know a quiz that was added since. Both load together, within seconds.
      tasks.data && tasks.data.fetchedAt > tracker.fetchedAt - 600_000
        ? markFinished(tracker.courses, tasks.data)
        : tracker.courses,
      known,
    ),
  };
  const fileCourses = withShortNames(files.list?.courses ?? [], known);
  const news = useSeen(baseUrl, tracker, shown, loading);
  // Never anything from a disconnected מידע-נט.
  const yedion = saved?.access ? saved : undefined;
  const tabs = buildTabs(
    {
      baseUrl,
      courses: shown?.courses,
      items: tasks.data?.items,
      listFailed: !!tasks.error,
      lessons: yedion?.lessons,
      exams: yedion?.exams,
      tests: yedion?.tests,
      scores: saved?.scores,
      files: files.list && fileCourses,
      filesAt: files.list?.at,
      pack: saved?.pack,
      hidden: saved?.hidden,
      news: news.rows,
      known,
    },
    now,
  );
  const look: Look = { baseUrl, colors: saved?.colors ?? {} };
  // Only the very first load: later ones keep what is on screen.
  const firstLoad = loading && !tracker && !error;
  const courses = shown?.courses;
  const unchecked = firstLoad
    ? []
    : (courses ?? []).filter((c) => !isChecked(c) || c.postsFailed || !c.posts);
  // Details are on the tab that shows the data.
  const alerts: [string, TabId][] = [];
  if (yedion?.lessons?.unreadable && tab !== 'week') alerts.push(['alertYedionNext', 'week']);
  else if (yedion?.exams?.unreadable && tab !== 'tests') alerts.push(['alertYedionNext', 'tests']);
  if (yedion?.tests?.unreadable && tab !== 'tests') alerts.push(['alertYedionTests', 'tests']);

  const panel = (id: TabId) => ({
    id: `panel-${id}`,
    class: 'panel',
    hidden: tab !== id,
    tabIndex: -1,
  });
  const content = (id: TabId, children: preact.ComponentChildren) => (
    <div {...panel(id)}>
      <h2 class="sr">{tabName(id)}</h2>
      {firstLoad ? (
        <div class="box quiet">
          <p>{t('loading')}</p>
        </div>
      ) : (
        children
      )}
    </div>
  );

  return (
    <>
      <Header
        fetchedAt={tracker?.fetchedAt}
        loading={loading || tasks.loading}
        onRefresh={refreshAll}
        end={<OpenSettings quiet />}
        marked={news.done}
      >
        {news.button && (
          <button type="button" class="seen" onClick={(e) => void news.toggle(e)}>
            {t(news.done ? 'newUndo' : 'newSeen')}
          </button>
        )}
      </Header>
      <Line
        look={look}
        line={tabs.line}
        now={now}
        loading={firstLoad}
        lessons={!!yedion?.lessons}
        missing={{
          lesson: !!yedion && !yedion.lessons,
          exam: !!yedion && !yedion.exams,
        }}
      />
      <nav class={`tabs ${tab}`} aria-label={t('sections')}>
        {TABS.map(([id, label]) => {
          const count = id === 'week' ? tabs.week.count : tabs[id].count;
          const today =
            id === 'posts' &&
            tabs.posts.blocks.some((b) => b.posts.some((post) => eventToday(post, now)));
          return (
            <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>
              {t(label)}
              {!firstLoad && today && (
                <>
                  {' '}
                  <span class="is-today">
                    <span aria-hidden="true">◷</span> <span class="word">{t('group_today')}</span>
                  </span>
                </>
              )}
              {!firstLoad && count > 0 && (
                <>
                  {' '}
                  <span class="count">
                    <bdi>{count}</bdi> {t(count > 1 ? 'newCount' : 'newMark')}
                  </span>
                </>
              )}
            </a>
          );
        })}
      </nav>
      {/* The open tab's sheet: the notices are on it, or they would cut the tab from it. */}
      <div class={`sheet ${tab}${moved ? ' moved' : ''}`}>
        {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!tracker} />}
        {tasks.error && tasks.error !== error && (
          <div role="alert" class="notice tasks-failed">
            <p>{t('nextTaskFailed')}</p>
            {tasks.data && (
              <p>
                {t('savedData')} {t('updated')} <bdi>{fullDate(tasks.data.fetchedAt)}</bdi>
              </p>
            )}
          </div>
        )}
        {unchecked.length > 0 && (
          <div class="notice unchecked">
            <p>
              {t('alertPartial')}
              {unchecked.length < courses!.length &&
                unchecked.map((course, i) => (
                  <span key={course.id}>
                    {i > 0 ? ', ' : ' '}
                    <CourseLink look={look} course={course} />
                  </span>
                ))}
            </p>
          </div>
        )}
        {alerts.length > 0 && (
          <div class="notice alerts">
            {alerts.map(([text, to]) => (
              <p key={text}>
                {t(text)}{' '}
                <a href={`#${to}`} aria-label={`${t('alertDetails')}: ${tabName(to)}`}>
                  {t('alertDetails')}
                </a>
              </p>
            ))}
          </div>
        )}
        {/* All stay mounted, so typed input, open folds and the ask panel survive a switch. */}
        {content(
          'tasks',
          <Tasks
            look={look}
            tab={tabs.tasks}
            now={now}
            courses={courses?.length}
            listed={!!tasks.data && !tasks.error}
          />,
        )}
        {content(
          'posts',
          <Posts
            look={look}
            tab={tabs.posts}
            filter={topic}
            now={now}
            courses={courses}
            asking={asking}
          />,
        )}
        {content(
          'tests',
          <Tests
            look={look}
            tab={tabs.tests}
            view={view}
            now={now}
            loaded={!!tracker}
            courses={courses?.filter((c) => !c.failed).length ?? 0}
            access={saved?.access}
            tests={yedion?.tests}
            exams={yedion?.exams}
          />,
        )}
        {content(
          'files',
          // Not before the hidden files are known, or they show for a moment.
          saved && (
            <Files
              open={tab === 'files'}
              look={look}
              tab={tabs.files}
              files={files}
              courses={fileCourses}
              loaded={!!tracker}
              total={courses?.length ?? 0}
            />
          ),
        )}
        {content(
          'week',
          <>
            <Week
              look={look}
              tab={tabs.week}
              now={now}
              access={saved?.access}
              lessons={yedion?.lessons}
            />
            <Calendar
              yedion={saved}
              items={tasks.data?.items}
              courses={courses}
              tasksFetchedAt={tasks.data?.fetchedAt}
              tasksLoading={tasks.loading}
              tasksError={tasks.error}
            />
          </>,
        )}
      </div>
    </>
  );
}

export function App() {
  return <Page>{(baseUrl) => <Dashboard key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
