/** מבחנים וציונים: exams, the tests of מידע-נט and everything that has a grade. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayWords } from '../../lib/israelTime';
import { t } from '../../lib/page';
import {
  isOfficial,
  savedState,
  TESTS_VIEWS,
  testsView,
  type ExamEntry,
  type Graded,
  type Result,
  type Tab,
  type Tests as Content,
  type TestsView,
} from '../../lib/tabs';
import { examSoon, knownRoom, noRoomsYet, type Exam, type Saved } from '../../lib/yedion/schedule';
import { saveScore, type Score } from '../../lib/yedion/score';
import type { FileKind, Test, TestsData } from '../../lib/yedion/yedion';
import { getFile, type FileState } from './getFile';
import { Needed } from './Needed';
import {
  Box,
  Cap,
  ColHead,
  ConnectBox,
  dayAndTime,
  Fold,
  fullDate,
  Group,
  names,
  Notice,
  Row,
  shortDay,
  Title,
  YedionLink,
  type Look,
} from './parts';
import { ScoreForm, ScoreResult } from './Score';

const FILES = [
  ['notebook', 'fileNotebook'],
  ['solution', 'fileSolution'],
] as const;

const FILE_LINES: Record<FileState, string> = {
  working: 'getWorking',
  login: 'getLogin',
  done: 'getDone',
  failed: 'getFailed',
  missing: 'getMissing',
};

function FileLine({ state }: { state: FileState }) {
  return (
    <p class={state === 'working' || state === 'done' ? 'muted' : 'notice'}>
      {t(FILE_LINES[state])}
      {(state === 'failed' || state === 'missing') && (
        <>
          {' '}
          <YedionLink />
        </>
      )}
    </p>
  );
}

/** A grade out of its maximum, or the site's own word for it. */
function Grade({ grade, max }: { grade: string; max?: string | null }) {
  if (!isOfficial(grade)) {
    return (
      <span class="muted">
        <Cap k="columnGrade" />
        <bdi>{grade || '—'}</bdi>
      </span>
    );
  }
  return (
    <span class="grade">
      <Cap k="columnGrade" />
      <b>
        <bdi dir="ltr">{max ? `${grade} / ${max}` : grade}</bdi>
      </b>
    </span>
  );
}

const VIEWS: Record<TestsView, string> = {
  all: 'topicAll',
  grades: 'testsGrades',
  exams: 'testsExams',
};

const rowCount = (blocks: ReturnType<typeof testsView>) =>
  blocks.reduce(
    (sum, { exams, tests, tasks }) =>
      sum +
      exams.length +
      [tests.shown, tests.rest, tasks.shown, tasks.rest].reduce((n, list) => n + list.length, 0),
    0,
  );

/** Tells apart buttons with the same text for a screen reader, two sittings included. */
const spoken = (course: string, { name, sitting }: Test) =>
  [course, name, sitting && `${t('nextSitting')} ${sitting}`].filter(Boolean).join(', ');

const sitting = (value: string) =>
  value && (
    <>
      {' · '}
      {t('nextSitting')} <bdi>{value}</bdi>
    </>
  );

/** The files and the score of tests. One score form at a time. */
function useTestTools() {
  // The last press. Without a state it is still asking the open tabs.
  const [file, setFile] = useState<{ key: string; state?: FileState }>();
  const busy = !!file && (!file.state || file.state === 'working' || file.state === 'login');
  // Ahead of the screen, so that a second press right away does nothing.
  const pressing = useRef(false);
  const last = useRef<AbortController>(undefined);
  useEffect(() => () => last.current?.abort(), []);
  useEffect(() => {
    if (file?.state !== 'done') return;
    const timer = setTimeout(() => setFile(undefined), 10_000);
    return () => clearTimeout(timer);
  }, [file]);
  const [open, setOpen] = useState<string>();
  // The element to focus once it is on screen: `button:<key>` or `result:<key>`.
  const focusNext = useRef<string | undefined>(undefined);
  const focus = (id: string) => (element: HTMLElement | null) => {
    if (!element || focusNext.current !== id) return;
    focusNext.current = undefined;
    element.focus();
  };

  async function press(key: string, kind: FileKind) {
    if (pressing.current) return;
    pressing.current = true;
    // It may still be watching the page after "done".
    last.current?.abort();
    last.current = new AbortController();
    setFile({ key });
    const report = (state: FileState) => {
      pressing.current = state === 'working' || state === 'login';
      setFile({ key, state });
    };
    await getFile(key, kind, report, last.current.signal);
  }

  const canCalculate = (test: Test) => test.solution && !isOfficial(test.grade);

  /** `course`: the name on screen, so that two buttons with one text sound different. */
  function buttons(test: Test, course: string, saved?: Score) {
    const files = FILES.filter(([kind]) => test[kind]);
    const calculate = canCalculate(test) && !saved;
    if (!files.length && !calculate) return null;
    return (
      <div class="acts">
        {files.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            class="file"
            aria-label={`${t(label)}: ${spoken(course, test)}`}
            // Not `disabled`, which would lose the focus.
            aria-disabled={busy}
            // The second click of a double click must not press again.
            onClick={(e) => e.detail > 1 || void press(test.key, kind)}
          >
            {t(label)}
          </button>
        ))}
        {calculate && (
          <button
            type="button"
            class="score-open"
            aria-label={`${t('scoreOpen')}: ${spoken(course, test)}`}
            ref={focus(`button:${test.key}`)}
            aria-expanded={open === test.key}
            onClick={() => setOpen(open === test.key ? undefined : test.key)}
          >
            {t('scoreOpen')}
          </button>
        )}
      </div>
    );
  }

  function under(test: Test, course: string, saved?: Score) {
    if (!FILES.some(([kind]) => test[kind])) return null;
    return (
      <>
        {/* Always there, or a screen reader misses the first words put in it. */}
        <div role="status" class="file-line">
          {file?.key === test.key && file.state && <FileLine state={file.state} />}
        </div>
        {scoring(test, course, saved)}
      </>
    );
  }

  function scoring(test: Test, course: string, saved?: Score) {
    if (!canCalculate(test)) return null;
    if (saved) {
      return (
        <ScoreResult
          score={saved}
          removeLabel={`${t('scoreRemove')}: ${spoken(course, test)}`}
          labelRef={focus(`result:${test.key}`)}
          onRemove={() => {
            focusNext.current = `button:${test.key}`;
            void saveScore(test.key, undefined);
          }}
        />
      );
    }
    if (open !== test.key) return null;
    return (
      <ScoreForm
        course={test.course}
        onCancel={() => {
          focusNext.current = `button:${test.key}`;
          setOpen(undefined);
        }}
        onScore={async (score) => {
          focusNext.current = `result:${test.key}`;
          await saveScore(test.key, score);
          setOpen(undefined);
        }}
      />
    );
  }

  return { buttons, under };
}
type Tools = ReturnType<typeof useTestTools>;

function ExamRow(props: {
  entry: ExamEntry;
  course: string;
  now: number;
  tools: Tools;
  /** Said once above, not on every row. */
  noRooms: boolean;
}) {
  const { entry, course, now, tools, noRooms } = props;
  const { exam, test, score } = entry;
  const { day } = dayWords(exam.start, now, t('locale'));
  const soon = examSoon(exam.start, now);
  const days = soon ? (
    <span class="pill warn">
      ◷ <bdi>{day}</bdi>
    </span>
  ) : (
    <bdi>{day}</bdi>
  );
  return (
    <Row
      title={
        <>
          <span class="title">
            <bdi>{exam.type}</bdi>
            {sitting(exam.sitting)}
          </span>
          {(!noRooms || soon) && (
            <span class="sub">
              {t('nextWhere')} <bdi>{knownRoom(exam.room) || t('examNotSet')}</bdi>
            </span>
          )}
        </>
      }
      middle={
        <>
          <Cap k="colDate" />
          <b class="exam-date">
            <bdi>{exam.timed ? dayAndTime(exam.start) : shortDay(exam.start)}</bdi>
          </b>
          <div>{days}</div>
        </>
      }
      end={
        test && (
          <>
            {isOfficial(test.grade) && <Grade grade={test.grade} />}
            {tools.buttons(test, course, score)}
          </>
        )
      }
      under={test && tools.under(test, course, score)}
    />
  );
}

function WorkRow({ work }: { work: Graded }) {
  return (
    <Row
      title={<Title title={work.title} url={work.url} isNew={work.isNew} />}
      middle={
        work.due !== undefined && (
          <>
            <Cap k="colDate" />
            <bdi>{shortDay(work.due)}</bdi>
          </>
        )
      }
      end={<Grade grade={work.grade} max={work.max} />}
    />
  );
}

function ResultRow(props: { result: Result; course: string; tools: Tools }) {
  const { result, course, tools } = props;
  if ('work' in result) return <WorkRow work={result.work} />;
  const { test, score } = result;
  return (
    <Row
      title={
        <>
          <span class="title">
            <bdi>{test.name}</bdi>
            {sitting(test.sitting)}
          </span>
        </>
      }
      middle={
        test.appealBy && (
          <>
            <span class="sub">{t('columnAppealBy')}</span>
            <bdi>{test.appealBy}</bdi>
          </>
        )
      }
      end={
        <>
          <Grade grade={test.grade} />
          {tools.buttons(test, course, score)}
        </>
      }
      under={tools.under(test, course, score)}
    />
  );
}

/** What is wrong with the saved tests and exams. */
function Problems({ tests, exams, now }: { tests?: TestsData; exams?: Saved<Exam>; now: number }) {
  const ahead = (exams?.items ?? []).filter((e) => e.start > now - 86_400_000);
  const state = savedState(exams, ahead, 30, now);
  return (
    <>
      {tests?.unreadable && (
        <div role="alert" class="notice">
          <p>
            {t('testsUnreadable')} <YedionLink />
          </p>
        </div>
      )}
      {exams?.unreadable && (
        <Notice text="nextUnreadable">
          <YedionLink />
        </Notice>
      )}
      {state?.past && (
        <Notice text="nextExamsPast">
          {t('nextExamsHint')} <YedionLink />
        </Notice>
      )}
      {state?.old && !exams!.unreadable && (
        <Notice text="nextOld">
          <YedionLink />
        </Notice>
      )}
    </>
  );
}

interface Props {
  look: Look;
  tab: Tab<Content>;
  view: TestsView;
  now: number;
  /** The tracker loaded. */
  loaded: boolean;
  courses: number;
  /** Undefined while being read. */
  access?: boolean;
  tests?: TestsData;
  exams?: Saved<Exam>;
}

export function Tests({ look, tab, view, now, loaded, courses, access, tests, exams }: Props) {
  const tools = useTestTools();
  const readAt = Math.min(
    ...[tests && (tests.tests.length || !tests.unreadable) && tests.readAt, exams?.readAt].filter(
      (at): at is number => typeof at === 'number',
    ),
  );
  // "Nothing" may be said only when everything was checked.
  const allChecked = loaded && courses > 0 && tab.empty.length === courses;
  const noRooms = noRoomsYet(tab.blocks.flatMap((b) => b.exams.map((e) => e.exam)));
  const blocks = testsView(tab.blocks, view);
  // The hints and the files of the other filter are not this one's business.
  const needTests = view !== 'exams' && !tests;
  const needExams = view !== 'grades' && !exams;
  const checked =
    loaded && (view === 'grades' ? tests && !tests.unreadable : exams && !exams.unreadable);
  const files =
    view !== 'exams' || blocks.some((b) => b.exams.some((entry) => entry.test !== undefined));
  return (
    <>
      {!loaded && <Box text="coursesNotLoaded" />}
      {access === false && <ConnectBox hint="testsConnectHint" />}
      {access && <Problems tests={tests} exams={exams} now={now} />}
      {access && (needTests || needExams) && (
        <div class="box">
          {needTests && <p>{t('testsOpenHint')}</p>}
          {needExams && <p>{t('nextExamsHint')}</p>}
          <YedionLink button />
        </div>
      )}
      <nav class="bar" aria-label={t('testsFilter')}>
        {TESTS_VIEWS.map((id) => {
          const n = rowCount(testsView(tab.blocks, id));
          return (
            <a
              key={id}
              class="chip"
              href={id === 'all' ? '#tests' : `#tests/${id}`}
              aria-current={view === id ? 'true' : undefined}
            >
              {t(VIEWS[id])}
              {n > 0 && <bdi>{n}</bdi>}
            </a>
          );
        })}
      </nav>
      <p class="sr" role="status">
        {t('searchCount')} {rowCount(blocks)}
      </p>
      {noRooms && view !== 'grades' && <p class="rooms">{t('examNoRooms')}</p>}
      {blocks.length > 0 && <ColHead titles={['colName', 'colDate', files ? 'colGrade' : '']} />}
      {blocks.map((block) => {
        // The exams filter has no fold: every exam is a row.
        const rows = view === 'exams' ? block.exams : block.exams.slice(0, 1);
        const more = view === 'exams' ? [] : block.exams.slice(1);
        const results = block.tests;
        return (
          <Group key={block.key} look={look} course={block.course} name={block.name}>
            {(rows.length > 0 || results.shown.length > 0) && (
              <div class="part tests-part">
                {view !== 'exams' && <h3>{t('partTests')}</h3>}
                <ul>
                  {rows.map((entry) => (
                    <ExamRow
                      key={`${entry.exam.start} ${entry.exam.type} ${entry.exam.sitting}`}
                      entry={entry}
                      course={block.name}
                      now={now}
                      tools={tools}
                      noRooms={noRooms}
                    />
                  ))}
                  {results.shown.map((result) => (
                    <ResultRow key={result.key} result={result} course={block.name} tools={tools} />
                  ))}
                </ul>
                {more.length > 0 && (
                  <Fold label={t('nextMoreExams')} count={more.length}>
                    <ul>
                      {more.map((entry) => (
                        <ExamRow
                          key={`${entry.exam.start} ${entry.exam.type} ${entry.exam.sitting}`}
                          entry={entry}
                          course={block.name}
                          now={now}
                          tools={tools}
                          noRooms={noRooms}
                        />
                      ))}
                    </ul>
                  </Fold>
                )}
                {results.rest.length > 0 && (
                  <Fold label={`${t('moreIn')} ${t('partTests')}`} count={results.rest.length}>
                    <ul>
                      {results.rest.map((result) => (
                        <ResultRow
                          key={result.key}
                          result={result}
                          course={block.name}
                          tools={tools}
                        />
                      ))}
                    </ul>
                  </Fold>
                )}
              </div>
            )}
            {block.tasks.shown.length > 0 && (
              <div class="part tasks-part">
                <h3>{t('tabTasks')}</h3>
                <ul>
                  {block.tasks.shown.map((work) => (
                    <WorkRow key={work.key} work={work} />
                  ))}
                </ul>
                {block.tasks.rest.length > 0 && (
                  <Fold label={t('tasksOlder')} count={block.tasks.rest.length}>
                    <ul>
                      {block.tasks.rest.map((work) => (
                        <WorkRow key={work.key} work={work} />
                      ))}
                    </ul>
                  </Fold>
                )}
              </div>
            )}
          </Group>
        );
      })}
      {view === 'all' && !blocks.length && allChecked && <Box text="testsEmpty" />}
      {view !== 'all' && !blocks.length && checked && (
        <Box text={view === 'grades' ? 'gradesEmpty' : 'examsEmpty'} />
      )}
      <div class="foot">
        {blocks.length > 0 || Number.isFinite(readAt) ? (
          <p class="muted">
            {view === 'all' && tab.empty.length > 0 && blocks.length > 0 && (
              <>
                {t('testsNone')} {names(tab.empty)}.{' '}
              </>
            )}
            {view !== 'all' && blocks.length > 0 && (
              <>{t(view === 'grades' ? 'testsOnlyGrades' : 'testsOnlyExams')} </>
            )}
            {access && Number.isFinite(readAt) && (
              <>
                {t('testsReadAt')} <bdi>{fullDate(readAt)}</bdi>
              </>
            )}
          </p>
        ) : null}
        {view !== 'exams' && access && tests && (
          <p class="muted">
            {t('averageHint')} <YedionLink />
          </p>
        )}
        <Needed />
      </div>
    </>
  );
}
