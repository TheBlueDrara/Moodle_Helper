import { CourseMark } from '../../components/CourseMark';
import { Icon, Onward } from '../../components/Icon';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  ChangeLink,
  ErrorNotice,
  Header,
  OpenSettings,
  Page,
  useMoodleData,
  Skeleton,
} from '../../components/Page';
import { readCourseColors } from '../../lib/courseColor';
import { readHidden, readPack } from '../../lib/pack';
import { knownCourses, withShortNames } from '../../lib/courseName';
import { dayWords, israelDay } from '../../lib/israelTime';
import { readOwn } from '../../lib/ownTasks';
import { isChecked } from '../../lib/moodle/changes';
import { relativeTime } from '../../lib/moodle/items';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';
import { readTracker, withFinished, type TrackerResult } from '../../lib/moodle/tracker';
import { GUIDES, type Guide } from '../../lib/guides';
import { t } from '../../lib/page';
import { checkMinutes } from '../../lib/settings';
import { buildTabs, eventToday, savedState, TESTS_VIEWS, type TestsView } from '../../lib/tabs';
import { useYedion } from '../../lib/useYedion';
import { joinUrl } from '../../lib/zoomLink';
import type { Asked } from '../../lib/yedion/ask';
import {
  examMark,
  type CourseGrade,
  type Exam,
  type Lesson,
  type Saved,
  type SemesterLesson,
} from '../../lib/yedion/schedule';
import { readScores } from '../../lib/yedion/score';
import type { TestsData } from '../../lib/yedion/yedion';
import { useAsk } from './Ask';
import { Calendar } from './Calendar';
import { Files } from './Files';
import { Help } from './Help';
import { JobBar, useLongJob } from './JobBar';
import { clock, colorClass, CourseLink, dayAndTime, fullDate, shortDay, type Look } from './parts';
import { Posts, TOPICS, type Filter } from './Posts';
import { Recordings } from './Recordings';
import { useSearchList } from './Search';
import { Tasks } from './Tasks';
import { Tests } from './Tests';
import { ToldSource } from '../../components/ToldSource';
import { useSeen } from './useSeen';
import { Week } from './Week';

const TABS = [
  ['tasks', 'tabTasks'],
  ['tests', 'tabTests'],
  ['files', 'tabFiles'],
  ['recordings', 'tabRecordings'],
  ['week', 'tabWeek'],
  ['posts', 'tabPosts'],
  ['help', 'tabHelp'],
] as const;
type TabId = (typeof TABS)[number][0];

/** Addresses of the earlier tabs. */
const OLD: Record<string, TabId> = { next: 'tasks', courses: 'tasks', new: 'posts' };

const DAY = 86_400_000;

const tabName = (tab: TabId) => t(TABS.find(([id]) => id === tab)![1]);

function address(): {
  tab: TabId;
  topic: Filter;
  view: TestsView;
  /** The timetable's view by semester. */
  semester: boolean;
  card?: string;
  guide?: Guide;
} {
  // After the slash: a filter of that tab. A course ID at the end opens its card.
  const [hash = '', ...rest] = location.hash.slice(1).split('/');
  const [filter] = rest;
  return {
    card: /^\d+$/.test(rest.at(-1) ?? '') ? rest.at(-1) : undefined,
    tab: TABS.find(([id]) => id === (OLD[hash] ?? hash))?.[0] ?? 'tasks',
    topic: TOPICS.find(([id]) => id === filter)?.[0] ?? 'all',
    view: TESTS_VIEWS.find((id) => id === filter) ?? 'all',
    semester: filter === 'semester',
    guide: GUIDES.find((g) => g.slug === filter),
  };
}

/** The tab and the topic are in the address, so Back, reload and links work. */
function useAddress() {
  // `moved`: the tab was changed here, so the next one opens softly.
  const [nav, setNav] = useState({ ...address(), focus: false, moved: false });
  const drawn = useRef(location.hash).current;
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
    // The address may have changed since the first drawing, before anyone listened.
    if (location.hash !== drawn) changed();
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
  const saved = (await browser.storage.local.get([
    'lessons',
    'exams',
    'semesters',
    'courseGrades',
    'tests',
    'askSent',
  ])) as {
    lessons?: Saved<Lesson>;
    exams?: Saved<Exam>;
    semesters?: Saved<SemesterLesson>;
    tests?: TestsData;
    courseGrades?: Saved<CourseGrade>;
    askSent?: Asked;
  };
  return {
    ...saved,
    scores: await readScores(),
    known: await knownCourses(),
    colors: await readCourseColors(baseUrl),
    pack: await readPack(baseUrl),
    own: await readOwn(baseUrl),
    hidden: await readHidden(baseUrl),
  };
}

/** What one of the three cards says. */
interface Card {
  course?: { id: number; name: string };
  href: string;
  /** Opens in a new tab. */
  out?: boolean;
  /** When it is. */
  time?: string;
  /** Under the time: the course and what it is. */
  what?: preact.ComponentChildren;
  title?: string;
  /** Instead of the time and the rest. */
  state?: string;
  /** Marks beside the time. A link among them is its own, never inside the card's. */
  marks?: preact.ComponentChildren;
}

function Tile({
  look,
  kind,
  label,
  card,
}: {
  look: Look;
  kind: string;
  label: preact.ComponentChildren;
  card: Card;
}) {
  const { course, href, out, time, what, title, state, marks } = card;
  const id = (part: string) => `now-${kind}-${part}`;
  const waits = state?.endsWith('Waits');
  return (
    <div class={`tile ${kind} ${colorClass(look, course)}`}>
      <span class="muted" id={id('label')}>
        {label}
      </span>
      {time && <b id={id('time')}>{time}</b>}
      {marks}
      <a
        class={what ? 'main wide' : 'main'}
        href={href}
        title={title}
        {...(out && { target: '_blank', rel: 'noreferrer' })}
        // The label and the time are part of the link's name.
        aria-labelledby={`${id('label')} ${time ? `${id('time')} ` : ''}${id('what')}`}
      >
        <span
          id={id('what')}
          class={state ? (waits ? 'state wait' : 'state') : kind === 'task' ? 'cut' : undefined}
        >
          {state ? t(state) : what}
        </span>
        {/* There is something to do there. */}
        {(waits || state === 'lineOld' || state?.endsWith('Past')) && (
          <span class="onward">
            <Icon name="arrow-left" />
          </span>
        )}
      </a>
    </div>
  );
}

/** The three cards above the tabs: what comes next. */
function Cards(props: {
  look: Look;
  line: ReturnType<typeof buildTabs>['line'];
  now: number;
  loading: boolean;
  /** מידע-נט is not connected. */
  unconnected: boolean;
  /** Lessons are saved and may be shown. */
  lessons: boolean;
  /** The homework list is good, or on its way: nothing to warn about. */
  listed: boolean;
  /** What a card says when it has nothing to show. No words for the lesson or the exam: no card. */
  nothing: { task: string; lesson?: string; exam?: string };
}) {
  const { look, line, now, loading, unconnected, lessons, listed, nothing } = props;
  const { task, late, lateOwn, lateIn, lesson, exam, told } = line;
  const own = !!task?.entry.own;
  // From three days ahead the large words are the days alone, and the date goes under them.
  const far = (at: number) => israelDay(at) - israelDay(now) >= 3;
  const when = (at: number, timed = true) =>
    `${dayWords(at, now, t('locale')).day}${timed && !far(at) ? `, ${clock(at)}` : ''}`;
  const date = (at: number, timed = true) =>
    far(at) && then(timed ? dayAndTime(at) : shortDay(at), 'date');
  const named = (it: { course?: { id: number; name: string }; name: string }) => (
    <>
      <CourseMark colour={colorClass(look, it.course)} />
      <bdi>{it.course?.name ?? it.name}</bdi>
    </>
  );
  const then = (text: string, kind?: string) =>
    text && (
      <>
        {' · '}
        <bdi class={kind}>{text}</bdi>
      </>
    );
  const change = lesson?.entry.change;
  const zoom = t(lesson?.entry.page ? 'zoomPage' : 'zoomLink');
  const mark = exam && examMark(exam.entry.exam, now);
  const cards: [kind: 'task' | 'lesson' | 'exam', label: string, card: Card | undefined][] = [
    [
      'task',
      own ? 'lineNextOwn' : task || nothing.task === 'taskWaits' ? 'lineNextTask' : 'type_assign',
      {
        ...(task
          ? {
              course: task.course,
              href: task.entry.url,
              out: !own,
              title: task.entry.title,
              time: own
                ? dayWords(task.entry.due!, now, t('locale')).day
                : relativeTime(task.entry.due!, now, t('locale')),
              what: (
                <>
                  {named(task)}
                  {then(task.entry.title)}
                </>
              ),
            }
          : { href: '#tasks', state: nothing.task }),
        marks: (
          <>
            {task && !own && task.entry.module === 'assign' && !!task.course?.id && (
              <a
                class="zoom"
                href={`#tasks/${task.course.id}`}
                aria-label={`${t('handButton')}: ${task.entry.title}`}
              >
                {t('handButton')}
              </a>
            )}
            {/* Or it looks as if Moodle has nothing sooner. */}
            {own && !listed && <span class="pill warn">{t('lineStale')}</span>}
            {late > 0 && (
              <a href={lateIn === undefined ? '#tasks' : `#tasks/${lateIn}`} class="late">
                <span class="pill bad">
                  <Icon name="circle-alert" />
                  {lateOwn < late ? (
                    <>
                      <bdi>{late}</bdi> {t('lineOverdue')}
                    </>
                  ) : late === 1 ? (
                    t('ownLateOne')
                  ) : (
                    <>
                      <bdi>{late}</bdi> {t('ownLateMany')}
                    </>
                  )}
                </span>
              </a>
            )}
          </>
        ),
      },
    ],
    [
      // Without a timetable, a meeting is all we know of.
      'lesson',
      lesson?.entry.zoom && !lessons
        ? lesson.entry.running
          ? 'lineZoom'
          : 'nextMeeting'
        : (lesson && !lesson.entry.running) || (!lesson && nothing.lesson === 'lessonWaits')
          ? 'nextLesson'
          : 'lineLesson',
      lesson
        ? {
            course: lesson.course,
            href: '#week',
            time: lesson.entry.running ? t('meetingNow') : when(lesson.entry.start),
            what: (
              <>
                {named(lesson)}
                {!lesson.entry.running && date(lesson.entry.start)}
                {then(
                  lesson.entry.room || (lesson.entry.zoom && !lesson.entry.url ? 'Zoom' : ''),
                  'room',
                )}
              </>
            ),
            marks: (
              <>
                {change && <ChangeLink change={change} short />}
                {lesson.entry.url && (
                  <a
                    class="zoom"
                    href={joinUrl(lesson.entry.url)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`${zoom}: ${lesson.course?.name ?? lesson.name}`}
                  >
                    {zoom}
                  </a>
                )}
              </>
            ),
          }
        : nothing.lesson
          ? { href: '#week', state: nothing.lesson }
          : undefined,
    ],
    [
      'exam',
      exam || told || nothing.exam === 'examWaits' ? 'nextExam' : 'columnTest',
      told
        ? {
            course: told.course,
            href: told.url,
            out: true,
            time: when(told.start, false),
            what: (
              <>
                {named({ course: told.course, name: told.course.name })}
                {date(told.start, false)}
                {then(told.name)}
                {then(told.timed ? `${t('toldBy')} ${clock(told.start)}` : '')}
                <ToldSource test={told} />
              </>
            ),
            // A doubtful list may be missing an exam that comes first.
            marks: nothing.exam && nothing.exam !== 'lineNoExam' && (
              <span class="pill warn">{t(nothing.exam)}</span>
            ),
          }
        : exam
          ? {
              course: exam.course,
              href: exam.course ? `#tests/exams/${exam.course.id}` : '#tests/exams',
              time: when(exam.entry.exam.start, exam.entry.exam.timed),
              what: (
                <>
                  {named(exam)}
                  {date(exam.entry.exam.start, exam.entry.exam.timed)}
                </>
              ),
              marks: mark && <span class="pill warn">{t(mark)}</span>,
            }
          : nothing.exam
            ? { href: '#tests/exams', state: nothing.exam }
            : undefined,
    ],
  ];
  return (
    <nav class="now" aria-label={t('lineLabel')}>
      {cards.map(([kind, label, card]) =>
        loading ? (
          <div key={kind} class={`tile ${kind}`}>
            <span class="muted">
              {t({ task: 'type_assign', lesson: 'lineLesson', exam: 'columnTest' }[kind])}:{' '}
              {t('loading')}
            </span>
          </div>
        ) : kind === 'exam' && unconnected ? (
          <p key={kind} class="tile exam off">
            <a class="main wide" href="#week">
              <Onward text={t('connectLine')} />
            </a>
          </p>
        ) : (
          card && (
            <Tile
              key={kind}
              look={look}
              kind={kind}
              label={
                label === 'lineNextOwn' ? (
                  <>
                    <Icon name="pencil" />
                    {t(label)}
                  </>
                ) : (
                  t(label)
                )
              }
              card={card}
            />
          )
        ),
      )}
    </nav>
  );
}

/** What a lesson or exam card says when nothing is ahead. Never "none" from a failed or old list. */
function nothingAhead<T>(
  saved: Saved<T> | undefined,
  ahead: (item: T) => boolean,
  days: number,
  now: number,
  [waits, none, past]: [string, string, string],
) {
  if (!saved) return waits;
  if (savedState(saved, saved.items.filter(ahead), days, now)!.past) return past;
  return saved.unreadable || now - saved.readAt > days * DAY ? 'lineOld' : none;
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
  const long = useLongJob();
  const nav = useAddress();
  const { tab, topic, view, moved } = nav;
  // Marked as done since the tasks tab was opened: they stay where they are.
  const [keepOwn, setKeepOwn] = useState<ReadonlySet<number>>(new Set<number>());
  useEffect(() => {
    if (tab !== 'tasks') setKeepOwn(new Set());
  }, [tab]);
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
  const attempted = useRef(Date.now());
  const refreshAll = (quiet?: boolean) => {
    attempted.current = Date.now();
    return Promise.all([
      refresh(quiet),
      tasks.refresh(quiet),
      // By itself only for someone who has looked at the files.
      quiet && !files.list ? true : loadFiles(true),
    ]).then((worked) => worked.every(Boolean));
  };
  // A page that stays open updates by itself, but not in the background.
  const again = useRef(refreshAll);
  again.current = refreshAll;
  useEffect(() => {
    const check = async () => {
      const wait = (await checkMinutes()) * 60_000;
      if (!document.hidden && Date.now() - attempted.current >= wait) void again.current(true);
    };
    const timer = setInterval(() => void check(), 60_000);
    const shown = () => void check();
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, []);

  const now = Date.now();
  const known = saved?.known ?? [];
  // For the screen only: `tracker` itself is what gets saved and compared.
  const shown = tracker && {
    ...tracker,
    courses: withShortNames(withFinished(tracker, tasks.data), known),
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
      courseGrades: yedion?.courseGrades,
      scores: saved?.scores,
      files: files.list && fileCourses,
      filesAt: files.list?.at,
      pack: saved?.pack,
      hidden: saved?.hidden,
      own: saved?.own,
      keepOwn,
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
  // May anything be said to be missing from the homework list? Not once it failed or grew old.
  const listed = !!tasks.data && !tasks.error && now - tasks.data.fetchedAt < DAY;
  const pending = tabs.tasks.blocks
    .flatMap((b) => [...b.late, ...b.open])
    .filter((task) => task.own?.done === undefined);
  // An own task must not silence a warning about Moodle's list.
  const waiting = pending.some((task) => !task.own);
  // The one rule for "no open homework", on the card and in the tab.
  const done =
    listed &&
    courses !== undefined &&
    !pending.length &&
    !unchecked.length &&
    !tabs.tasks.blocks.some((b) => b.failed);
  // A link to a course's card: open it once it is there, or give up once everything is in.
  const followed = useRef<object>(undefined);
  useEffect(() => {
    if (!nav.card || followed.current === nav || !saved || firstLoad) return;
    const card = document.querySelector(`#panel-${tab} [data-course="${nav.card}"]`);
    const details = card?.querySelector('details');
    if (!details && (loading || tasks.loading || files.loading)) return;
    followed.current = nav;
    if (details) {
      details.open = true;
      details.querySelector('summary')!.focus({ preventScroll: true });
      card!.scrollIntoView();
    }
    history.replaceState(history.state, '', location.hash.replace(/\/\d+$/, ''));
  });
  const examCalendar = tab === 'week' && view === 'exams';
  // Details are on the tab that shows the data.
  const alerts: [string, TabId][] = [];
  if (yedion?.lessons?.unreadable && tab !== 'week') alerts.push(['alertYedionNext', 'week']);
  else if (yedion?.exams?.unreadable && tab !== 'tests' && !examCalendar)
    alerts.push(['alertYedionNext', 'tests']);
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
      {firstLoad ? <Skeleton /> : children}
    </div>
  );

  return (
    <>
      <Header
        fetchedAt={tracker?.fetchedAt}
        loading={loading || tasks.loading || files.loading}
        onRefresh={() => refreshAll()}
        end={<OpenSettings quiet />}
        marked={news.done}
      >
        <a class="button ask-entry" href="#posts/help">
          {/* One flex item, or the space between the two is dropped. */}
          <span>
            {t('askShort')}
            <span class="long"> {t('askShortMore')}</span>
          </span>
        </a>
        {news.button && (
          <button type="button" class="quiet seen" onClick={(e) => void news.toggle(e)}>
            {t(news.done ? 'newUndo' : 'newSeen')}
          </button>
        )}
      </Header>
      <Cards
        look={look}
        line={tabs.line}
        now={now}
        loading={firstLoad}
        unconnected={saved?.access === false}
        lessons={!!yedion?.lessons}
        listed={listed || tasks.loading}
        nothing={{
          task: !(listed && courses !== undefined)
            ? tasks.loading
              ? 'loading'
              : tasks.data
                ? 'lineStale'
                : 'taskWaits'
            : done
              ? 'noOpenHomework'
              : unchecked.length
                ? 'linePartial'
                : 'lineNoMore',
          ...(yedion && {
            lesson: nothingAhead(yedion.lessons, (l) => l.end > now, 7, now, [
              'lessonWaits',
              'lineNoLesson',
              'lineLessonsPast',
            ]),
            exam: nothingAhead(yedion.exams, (e) => israelDay(e.start) >= israelDay(now), 30, now, [
              'examWaits',
              'lineNoExam',
              'lineExamsPast',
            ]),
          }),
        }}
      />
      <nav class={`tabs ${tab}`} aria-label={t('sections')}>
        {TABS.map(([id, label]) => {
          // Narrow at the end, with no number: a "?" where the word does not fit.
          if (id === 'help') {
            return (
              <a
                key={id}
                href={`#${id}`}
                title={t(label)}
                aria-current={tab === id ? 'page' : undefined}
              >
                <span class="q">
                  <Icon name="circle-help" />
                </span>
                <span class="help-word">{t(label)}</span>
              </a>
            );
          }
          // The recordings are never checked in the background: nothing there is known to be new.
          const count = id === 'recordings' ? 0 : tabs[id].count;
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
                    <Icon name="clock" />
                    <span class="word">{t('group_today')}</span>
                  </span>
                </>
              )}
              {!firstLoad && count > 0 && (
                <>
                  {' '}
                  <span class="count">
                    <bdi>{count}</bdi>{' '}
                    <span class="word">{t(count > 1 ? 'newCount' : 'newMark')}</span>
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
            courses={courses}
            onDone={(id) => setKeepOwn((ids) => new Set([...ids, id]))}
            onHandedIn={() => void refreshAll(true)}
            done={done}
            listed={listed}
            unknown={!listed && !waiting && !tasks.loading}
            partial={listed && !waiting && unchecked.length > 0}
            shown={tab === 'tasks'}
            ready={!!tracker && !!saved && (!!tasks.data || !tasks.loading)}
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
            shown={tab === 'posts'}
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
            courseGrades={yedion?.courseGrades}
            shown={tab === 'tests'}
            ready={!!tracker && !!saved}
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
          'recordings',
          <Recordings
            look={look}
            courses={courses}
            loaded={!!tracker}
            open={tab === 'recordings'}
            appError={error}
            long={long}
          />,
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
              exams={yedion?.exams}
              tests={tabs.tests.blocks}
              told={tabs.told}
              examsView={examCalendar}
              semesterView={tab === 'week' && nav.semester}
              semesters={yedion?.semesters}
              courses={courses}
            />
            <Calendar
              // Connect, or open מידע-נט, comes before adding dates.
              plain={
                saved?.access === false ||
                (!examCalendar &&
                  !!saved &&
                  !(nav.semester ? saved.semesters?.items.length : saved.lessons))
              }
              yedion={saved}
              items={tasks.data?.items}
              own={saved?.own}
              known={known}
              courses={courses}
              tasksFetchedAt={tasks.data?.fetchedAt}
              tasksLoading={tasks.loading}
              tasksError={tasks.error}
            />
          </>,
        )}
        {/* Not through `content`: it needs nothing from Moodle. */}
        <div {...panel('help')}>
          <Help guide={nav.guide} shown={tab === 'help'} />
        </div>
      </div>
      <JobBar long={long} />
    </>
  );
}

export function App() {
  return <Page>{(baseUrl) => <Dashboard key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
