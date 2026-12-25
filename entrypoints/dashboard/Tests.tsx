/** מבחנים וציונים: exams, the tests of מידע-נט and everything that has a grade. */
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import {
  appealDate,
  appealPassed,
  filterByDate,
  isOfficial,
  TESTS_VIEWS,
  testsView,
  type Dated,
  type Direction,
  type ExamEntry,
  type Graded,
  type GradeRow,
  type Result,
  type Tab,
  type Tests as Content,
  type TestsView,
} from '../../lib/tabs';
import {
  examChange,
  examSoon,
  knownRoom,
  noRoomsYet,
  type CourseGrade,
  type Exam,
  type Saved,
} from '../../lib/yedion/schedule';
import { saveScore, type Score } from '../../lib/yedion/score';
import type { Test, TestsData } from '../../lib/yedion/yedion';
import { ALL_DATES, DateLine, useHeld } from './DateFilter';
import { getFile, loadList, type FileState } from './getFile';
import { Needed } from './Needed';
import {
  Box,
  Cap,
  ColHead,
  ConnectBox,
  CalmCards,
  CourseCard,
  datedExam,
  dayAndTime,
  ExamNotices,
  examState,
  Notice,
  fullDate,
  mediumDay,
  NewCount,
  Part,
  Row,
  shortDay,
  Title,
  useKeptOrder,
  YedionLink,
  type Look,
} from './parts';
import { ScoreForm, ScoreResult } from './Score';
import { PressLine, usePress, type Lines } from './usePress';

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

const EXAM_LINES: Lines = {
  working: 'examsWorking',
  login: 'examsLogin',
  done: 'examsDone',
  failed: 'examsFailed',
};

/** Where an exam button is: by the box and notices, or at the bottom. Test keys have a "|". */
type ExamPlace = 'exams-main' | 'exams-foot';
type GradesPlace = 'grades-main' | 'grades-foot';

/** A grade out of its maximum, or the site's own word for it. */
function Grade({ grade, max }: { grade: string; max?: string | null }) {
  if (!isOfficial(grade)) {
    return (
      <span class="muted">
        <Cap k="columnGrade" />
        <bdi>{grade || t('gradeNotYet')}</bdi>
      </span>
    );
  }
  // How far up it is, only where that is certain: no text, no bonus, no grade without a maximum.
  const share = Number(grade) / Number(max);
  const scaled = Number(max) > 0 && share >= 0 && share <= 1;
  return (
    <span class={scaled ? 'grade scaled' : 'grade'}>
      <Cap k="columnGrade" />
      <b>
        <bdi dir="ltr">{max ? `${grade} / ${max}` : grade}</bdi>
      </b>
      {scaled && (
        <span class="meter" aria-hidden="true">
          <span style={{ inlineSize: `${share * 100}%` }} />
        </span>
      )}
    </span>
  );
}

const VIEWS: Record<TestsView, string> = {
  all: 'topicAll',
  grades: 'testsGrades',
  exams: 'testsExams',
};

/** The words and the direction of the date line, by view. */
const DATE_LINES: Record<TestsView, [label: string, direction: Direction]> = {
  all: ['testsDate', 'both'],
  grades: ['gradesDate', 'back'],
  exams: ['examsDate', 'ahead'],
};

type AnyRow = ExamEntry | GradeRow | Result | Graded;

const rowsOf = ({
  grades,
  exams,
  tests,
  tasks,
}: ReturnType<typeof testsView>[number]): AnyRow[] => [...grades, ...exams, ...tests, ...tasks];

function datedRow(row: AnyRow, now: number, wasNew: (entry: { key: string }) => boolean): Dated {
  if ('exam' in row) return datedExam(row.exam, now);
  const isNew = wasNew(row);
  if ('test' in row || 'appealBy' in row) {
    // Of מידע-נט: no date. The last day to appeal is not the test's day.
    const open = !appealPassed('test' in row ? row.test.appealBy : row.appealBy, now);
    return { isNew, keep: open, why: [open && 'whyAppeal'] };
  }
  return { at: 'work' in row ? row.work.due : row.due, isNew };
}

const rowCount = (blocks: ReturnType<typeof testsView>) => blocks.flatMap(rowsOf).length;

/** The grades list loads like the exam dates do. */
const GRADE_LINES: Lines = {
  working: 'courseGradesWorking',
  login: 'courseGradesLogin',
  done: 'courseGradesDone',
  failed: 'courseGradesFailed',
};

const OLD_GRADES = 30 * 86_400_000;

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

/** The files and the score of tests, and the exam dates. One press and one score form at a time. */
function useTestTools() {
  const { file, busy, press, button, line } = usePress();
  const [open, setOpen] = useState<string>();
  // The element to focus once it is on screen: `button:<key>` or `result:<key>`.
  const focusNext = useRef<string | undefined>(undefined);
  const focus = (id: string) => (element: HTMLElement | null) => {
    if (!element || focusNext.current !== id) return;
    focusNext.current = undefined;
    element.focus();
  };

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
            onClick={(e) =>
              e.detail > 1 ||
              void press(test.key, (report, signal) => getFile(test.key, kind, report, signal))
            }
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
          {file?.key === test.key && file.state && (
            <PressLine state={file.state} lines={FILE_LINES} />
          )}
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

  const examButton = (at: ExamPlace, read: boolean, style?: 'primary' | 'quiet') =>
    button(
      at,
      (report, signal) => loadList('exams', report, signal),
      read ? 'examsUpdate' : 'examsLoad',
      style,
    );

  const examLine = (at: ExamPlace) => line(at, EXAM_LINES, 'nextExamsHint');

  const gradesButton = (at: GradesPlace, read: boolean) =>
    button(
      at,
      (report, signal) => loadList('courseGrades', report, signal),
      read ? 'courseGradesUpdate' : 'courseGradesLoad',
      read ? 'quiet' : 'primary',
    );
  const gradesLine = (at: GradesPlace) => line(at, GRADE_LINES);

  return {
    buttons,
    under,
    examButton,
    examLine,
    gradesButton,
    gradesLine,
    pressed: !!file,
    last: file?.key,
  };
}
type Tools = ReturnType<typeof useTestTools>;

/** What changed in an exam, and what it was. A first hour or room has no "before". */
function Changed({ label, before }: { label?: string; before: string }) {
  if (!label) return null;
  const first = label.endsWith('Set');
  return (
    <div>
      <span class={first ? 'pill plain' : 'pill warn'}>{t(label)}</span>
      {!first && (
        <span class="sub before">
          {t('examBefore')} <bdi>{before}</bdi>
        </span>
      )}
    </div>
  );
}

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
  const change = examChange(exam, now);
  const { was } = exam;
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
          {/* A removed room is said here even when "no rooms yet" hides the others. */}
          {(!noRooms || soon || change.room) && (
            <span class="sub">
              {t('nextWhere')} <bdi>{knownRoom(exam.room) || t('examNotSet')}</bdi>
            </span>
          )}
          {change.room && <Changed label={change.room} before={knownRoom(was!.room)} />}
        </>
      }
      middle={
        <>
          <Cap k="colDate" />
          <div>
            <b class="exam-date">
              <bdi>{exam.timed ? dayAndTime(exam.start) : shortDay(exam.start)}</bdi>
            </b>
            {/* The dot stays with the date when the line wraps. */}
            {'\u00a0· '}
            <span class="left">{days}</span>
          </div>
          {change.date && (
            <Changed
              label={change.date}
              before={was!.timed ? dayAndTime(was!.start) : shortDay(was!.start)}
            />
          )}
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
      title={<Title title={work.title} url={work.url} isNew={work.isNew} plain />}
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

type ResultProps = { result: Result; course: string; tools: Tools };

function ResultRow({ result, course, tools }: ResultProps) {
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
        !!test.appealBy && (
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

/** `course`: its name, outside a course's card. */
function GradeRowItem(props: { row: GradeRow; course?: boolean; semester?: boolean }) {
  const { row, course, semester } = props;
  const kind = (
    <>
      <bdi>{row.kind}</bdi>
      {sitting(row.sitting)}
    </>
  );
  return (
    <Row
      title={
        <>
          <span class="title">{course ? <bdi>{row.course}</bdi> : kind}</span>
          {course && <span class="sub">{kind}</span>}
          {semester && (
            <span class="sub">
              <bdi>{row.semester}</bdi>
            </span>
          )}
        </>
      }
      middle={
        !!row.appealBy && (
          <>
            <span class="sub">{t('columnAppealBy')}</span>
            <bdi>{row.appealBy}</bdi>
          </>
        )
      }
      end={<Grade grade={row.grade} />}
    />
  );
}

/** The rows of courses that Moodle does not have, in one closed fold, by semester. */
function ExtraGrades({ rows }: { rows: GradeRow[] }) {
  if (!rows.length) return null;
  return (
    <details class="more-grades">
      <summary>
        {t('courseGradesExtra')} (<bdi>{new Set(rows.map((r) => r.course)).size}</bdi>)
      </summary>
      {[...new Set(rows.map((r) => r.semester))].map((semester) => (
        <section key={semester} class="part">
          <h3>
            <bdi>{semester}</bdi>
          </h3>
          <ul>
            {rows
              .filter((r) => r.semester === semester)
              .map((r) => (
                <GradeRowItem key={r.key} row={r} course />
              ))}
          </ul>
        </section>
      ))}
    </details>
  );
}

/** What is wrong with the saved tests and exams. */
function Problems(props: {
  tests?: TestsData;
  exams?: Saved<Exam>;
  now: number;
  button: ComponentChildren;
}) {
  const { tests, exams, now, button } = props;
  return (
    <>
      {tests?.unreadable && (
        <div role="alert" class="notice">
          <p>
            {t('testsUnreadable')} <YedionLink />
          </p>
        </div>
      )}
      <ExamNotices exams={exams} now={now} button={button} />
    </>
  );
}

type Block = ReturnType<typeof testsView>[number];

const changes = (exam: Exam, now: number) => Object.values(examChange(exam, now)).filter(Boolean);

/** What the closed card says about the exams: the next one, and what changed. */
function examLines({ exams }: Block, view: TestsView, now: number, noRooms: boolean) {
  const [first, second] = exams;
  if (!first) return null;
  const { exam } = first;
  const soon = examSoon(exam.start, now);
  const { day } = dayWords(exam.start, now, t('locale'));
  const date = <bdi>{exam.timed ? dayAndTime(exam.start) : shortDay(exam.start)}</bdi>;
  const left = soon ? (
    <span class="pill warn">
      ◷ <bdi>{day}</bdi>
    </span>
  ) : (
    <bdi>{day}</bdi>
  );
  return (
    <>
      {view === 'exams' && (
        <span class="card-line shut">
          <bdi>{exam.type}</bdi>
          {sitting(exam.sitting)}
        </span>
      )}
      <span class="card-line shut">
        {view === 'all' && `${t('columnTest')}: `}
        {left}
        {' · '}
        {date}
      </span>
      {view === 'exams' && (!noRooms || soon || examChange(exam, now).room) && (
        <span class="card-line shut muted">
          {t('nextWhere')} <bdi>{knownRoom(exam.room) || t('examNotSet')}</bdi>
        </span>
      )}
      {changes(exam, now).map((label) => (
        <span key={label} class="card-line shut">
          <span class={label!.endsWith('Set') ? 'pill plain' : 'pill warn'}>{t(label!)}</span>
        </span>
      ))}
      {exams.slice(1).some((e) => changes(e.exam, now).length) && (
        <span class="card-line shut">
          <span class="pill warn">{t('examHasChange')}</span>
        </span>
      )}
      {view === 'exams' && second && (
        <span class="card-line shut muted">
          {t('examsAlso')} <bdi>{mediumDay(second.exam.start)}</bdi>
        </span>
      )}
    </>
  );
}

/** What the closed card says about the course grades: one as it is, or how many numbers. */
function courseGradeLine({ grades }: Block) {
  const numbers = grades.filter((g) => isOfficial(g.grade));
  const one = numbers[0] ?? grades[0];
  if (!one) return null;
  return (
    <span class="card-line shut">
      {numbers.length < 2 ? (
        <>
          {t('courseGradeOne')} <bdi>{one.grade}</bdi>
        </>
      ) : (
        <>
          <bdi>{numbers.length}</bdi> {t('courseGradesTitle')}
        </>
      )}
    </span>
  );
}

/** The grades of a course: how many, the new ones by name, and a last day to appeal that is near. */
function gradeLines(block: Block, now: number) {
  const { tests: results, tasks: works } = block;
  const graded = [
    ...results.map((r) => ({
      isNew: r.isNew,
      title: 'work' in r ? r.work.title : r.test.name,
      grade: 'work' in r ? r.work.grade : r.test.grade,
      max: 'work' in r ? r.work.max : undefined,
    })),
    ...works,
  ];
  const onExams = block.exams.flatMap((e) => (e.test ? [e.test] : []));
  // Only numbers are grades: "טרם" and "עבר" are not.
  const own =
    graded.filter((g) => isOfficial(g.grade)).length +
    onExams.filter((test) => isOfficial(test.grade)).length;
  const without = graded.filter((g) => !isOfficial(g.grade)).length;
  // Course grades alone have their own line.
  const numbers = own || without ? own + block.grades.filter((g) => isOfficial(g.grade)).length : 0;
  const fresh = graded.filter((g) => g.isNew);
  const tests = [
    ...results.flatMap((r) => ('test' in r ? [r.test] : [])),
    ...onExams,
    ...block.grades,
  ];
  const appeal = Math.min(
    ...tests.flatMap((test) => {
      const date = appealDate(test.appealBy);
      const days = date === undefined ? -1 : israelDay(date) - israelDay(now);
      return days >= 0 && days <= 7 ? [date!] : [];
    }),
  );
  const [first] = fresh;
  return {
    count: (numbers > 0 || without > 0) && (
      <span class="card-line muted">
        {numbers > 0 && (numbers === 1 ? t('gradesCountOne') : `${numbers} ${t('testsGrades')}`)}
        {numbers > 0 && without > 0 && ' · '}
        {without > 0 && `${without} ${t('gradesWithout')}`}
      </span>
    ),
    urgent: (
      <>
        {first && (
          <span class="card-next shut">
            <NewCount n={fresh.length} />
            {' · '}
            <bdi>{first.title}</bdi>:{' '}
            <bdi dir="ltr">{first.max ? `${first.grade} / ${first.max}` : first.grade}</bdi>
          </span>
        )}
        {appeal < Infinity && (
          <span class="card-line shut">
            <span class="pill warn">
              ◷ {t('cardAppeal')} <bdi>{shortDay(appeal)}</bdi>
            </span>
          </span>
        )}
      </>
    ),
  };
}

function lines(block: Block, view: TestsView, now: number, noRooms: boolean) {
  const grades = view === 'exams' ? undefined : gradeLines(block, now);
  const exams = block.exams.length;
  return (
    <>
      {view !== 'grades' && examLines(block, view, now, noRooms)}
      {view !== 'exams' && courseGradeLine(block)}
      {grades?.count ||
        (exams > 0 && (
          <span class="card-line ajar muted">
            {exams === 1 ? t('examsCountOne') : `${exams} ${t('calExams')}`}
          </span>
        ))}
      {grades?.urgent}
    </>
  );
}

interface Props {
  look: Look;
  tab: Tab<Content> & { extra: GradeRow[] };
  view: TestsView;
  now: number;
  /** The tracker loaded. */
  loaded: boolean;
  courses: number;
  /** Undefined while being read. */
  access?: boolean;
  tests?: TestsData;
  exams?: Saved<Exam>;
  courseGrades?: Saved<CourseGrade>;
  /** This tab is the one on screen. */
  shown: boolean;
  /** The courses and the saved מידע-נט data are both in: the order may be fixed. */
  ready: boolean;
}

export function Tests(props: Props) {
  const { look, tab, view, now, loaded, courses, access, tests, exams, courseGrades } = props;
  const tools = useTestTools();
  const opened = useRef(new Set<string>()).current;
  const readAt = Math.min(
    ...[tests && (tests.tests.length || !tests.unreadable) && tests.readAt, exams?.readAt].filter(
      (at): at is number => typeof at === 'number',
    ),
  );
  // "Nothing" may be said only when everything was checked.
  const allChecked = loaded && courses > 0 && tab.empty.length === courses;
  const noRooms = noRoomsYet(tab.blocks.flatMap((b) => b.exams.map((e) => e.exam)));
  const viewed = testsView(tab.blocks, view);
  // Courses that Moodle does not have.
  const extraOf = (id: TestsView) => (id === 'exams' ? [] : tab.extra);
  const all = [...viewed.flatMap(rowsOf), ...extraOf(view)];
  const wasNew = useHeld(tab.blocks.flatMap((b) => [...b.tests, ...b.tasks]));
  // One choice for the three views, never saved.
  const [range, setRange] = useState(ALL_DATES);
  const [label, direction] = DATE_LINES[view];
  const byDate = (rows: AnyRow[], way: Direction) =>
    filterByDate(rows, range, now, way, (row) => datedRow(row, now, wasNew));
  const result = byDate(all, direction);
  const { filtering } = result;
  const inRange = new Set<AnyRow>(result.shown);
  const fit = <T extends AnyRow>(rows: T[]) => rows.filter((row) => inRange.has(row));
  const extra = fit(extraOf(view));
  const found = !filtering
    ? viewed
    : viewed
        .map((b) => ({
          ...b,
          grades: fit(b.grades),
          exams: fit(b.exams),
          tests: fit(b.tests),
          tasks: fit(b.tasks),
        }))
        .filter((b) => rowsOf(b).length);
  const blocks = useKeptOrder(found, props.shown, props.ready, `${view} ${JSON.stringify(range)}`);
  // The hints and the files of the other filter are not this one's business.
  const needTests = view !== 'exams' && !tests;
  const needExams = view !== 'grades' && !exams;
  const { past, old } = examState(exams, now);
  const flagged = !!(exams?.unreadable || past || old);
  // Under the exams filter, the date is the exams' own.
  const shownAt = view === 'exams' ? (exams?.readAt ?? Infinity) : readAt;
  const checked =
    loaded &&
    (view === 'grades' ? tests && !tests.unreadable : exams && !exams.unreadable && !past);
  const gradeItems = courseGrades?.items ?? [];
  const gradesRead = gradeItems.length > 0 && !courseGrades!.unreadable;
  const without = gradeItems.filter((g) => !g.grade || g.grade === 'טרם').length;
  // Saved course grades are on screen: under "ציונים" always, under "הכול" when there are rows.
  const gradesOnScreen =
    gradeItems.length > 0 &&
    (view === 'grades' ||
      (view === 'all' && (tab.extra.length > 0 || blocks.some((b) => b.grades.length))));
  const files =
    view !== 'exams' || viewed.some((b) => b.exams.some((entry) => entry.test !== undefined));
  return (
    <>
      {!loaded && <Box text="coursesNotLoaded" />}
      {access === false && <ConnectBox hint="testsConnectHint" />}
      {access && (
        <Problems
          tests={tests}
          exams={exams}
          now={now}
          button={tools.examButton('exams-main', true)}
        />
      )}
      {access && gradesOnScreen && courseGrades!.unreadable && <Notice text="nextUnreadable" />}
      {access &&
        gradesOnScreen &&
        !courseGrades!.unreadable &&
        now - courseGrades!.readAt > OLD_GRADES && <Notice text="courseGradesOld" />}
      {access && (needTests || needExams) && (
        <div class="box">
          {needExams && (
            <>
              <p>{t('examsMissing')}</p>
              {tools.examButton('exams-main', false, 'primary')}
            </>
          )}
          {needTests && <p>{t('testsOpenHint')}</p>}
          {needTests && (needExams ? <YedionLink /> : <YedionLink button />)}
        </div>
      )}
      {tools.examLine('exams-main')}
      {access && view === 'grades' && !gradeItems.length && (
        <div class="box">
          {/* The line below says it right after a press; this is for the next visit. */}
          <p>
            {t(
              courseGrades?.unreadable && !tools.pressed
                ? 'courseGradesFailed'
                : 'courseGradesMissing',
            )}
          </p>
          {tools.gradesButton('grades-main', false)}
        </div>
      )}
      {view === 'grades' && tools.gradesLine('grades-main')}
      <div class="viewbar">
        <nav class="bar" aria-label={t('testsFilter')}>
          {TESTS_VIEWS.map((id) => {
            const rows = [...testsView(tab.blocks, id).flatMap(rowsOf), ...extraOf(id)];
            const n = byDate(rows, DATE_LINES[id][1]).shown.length;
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
        {all.length > 0 && (
          <DateLine
            label={label}
            direction={direction}
            range={range}
            onChange={setRange}
            result={result}
          />
        )}
      </div>
      <p class="sr" role="status">
        {t('searchCount')} {rowCount(blocks) + extra.length}
      </p>
      {noRooms && view !== 'grades' && <p class="rooms">{t('examNoRooms')}</p>}
      {blocks.length > 0 && <ColHead titles={['colName', 'colDate', files ? 'colGrade' : '']} />}
      {blocks.length > 0 && (
        <div class="cards">
          {blocks.map((block) => {
            // The exams filter has every exam in one list.
            const rows = view === 'exams' ? block.exams : block.exams.slice(0, 1);
            const more = view === 'exams' ? [] : block.exams.slice(1);
            const examRows = (list: ExamEntry[]) =>
              list.map((entry) => (
                <ExamRow
                  key={`${entry.exam.start} ${entry.exam.type} ${entry.exam.sitting}`}
                  entry={entry}
                  course={block.name}
                  now={now}
                  tools={tools}
                  noRooms={noRooms}
                />
              ));
            const resultList = (list: Result[]) =>
              list.map((result) => (
                <ResultRow key={result.key} result={result} course={block.name} tools={tools} />
              ));
            const works = (list: Graded[]) =>
              list.map((work) => <WorkRow key={work.key} work={work} />);
            return (
              <CourseCard
                key={block.key}
                look={look}
                course={block.course}
                name={block.name}
                id={block.key}
                opened={opened}
                lines={lines(block, view, now, noRooms)}
              >
                {block.grades.length > 0 && (
                  <div class="part tests-part">
                    <h3>{t('courseGradesTitle')}</h3>
                    <ul>
                      {block.grades.map((row) => (
                        <GradeRowItem
                          key={row.key}
                          row={row}
                          // Identical names in different years: say which is which.
                          semester={new Set(block.grades.map((g) => g.semester)).size > 1}
                        />
                      ))}
                    </ul>
                  </div>
                )}
                {(rows.length > 0 || block.tests.length > 0) && (
                  <div class="part tests-part">
                    {view !== 'exams' && <h3>{t('partTests')}</h3>}
                    <ul>
                      {examRows(rows)}
                      {resultList(block.tests)}
                    </ul>
                  </div>
                )}
                {more.length > 0 && (
                  <Part class="tests-part" label={t('nextMoreExams')} count={more.length}>
                    {examRows(more)}
                  </Part>
                )}
                {block.tasks.length > 0 && (
                  <div class="part tasks-part">
                    <h3>{t('tabTasks')}</h3>
                    <ul>{works(block.tasks)}</ul>
                  </div>
                )}
              </CourseCard>
            );
          })}
          {view === 'all' && !filtering && (
            <CalmCards
              look={look}
              courses={tab.empty}
              text={gradesRead ? 'testsNone' : 'testsNoneYet'}
            />
          )}
        </div>
      )}
      <ExtraGrades rows={extra} />
      {all.length > 0 && !blocks.length && !extra.length && <Box text="datesEmpty" />}
      {view === 'all' && !viewed.length && allChecked && gradesRead && !tab.extra.length && (
        <Box text="testsEmpty" />
      )}
      {view === 'grades' && !all.length && checked && gradesRead && <Box text="gradesEmpty" />}
      {view === 'exams' && !viewed.length && checked && <Box text="examsEmpty" />}
      <div class="foot">
        {view === 'grades' && access && gradeItems.length > 0 && (
          <>
            {without > 0 && (
              <p class="muted">
                {t('courseGradesInList')} <bdi>{without}</bdi> {t('courseGradesWithout')}
              </p>
            )}
            <p class="muted">
              {t('courseGradesReadAt')} <bdi>{fullDate(courseGrades!.readAt)}</bdi>
            </p>
            <div class="exams-again">
              {tools.gradesButton('grades-foot', true)}
              {tools.gradesLine('grades-foot')}
            </div>
          </>
        )}
        {(view !== 'all' && viewed.length > 0) || (access && Number.isFinite(shownAt)) ? (
          <p class="muted">
            {view !== 'all' && viewed.length > 0 && (
              <>{t(view === 'grades' ? 'testsOnlyGrades' : 'testsOnlyExams')} </>
            )}
            {access && Number.isFinite(shownAt) && (
              <>
                {t('testsReadAt')} <bdi>{fullDate(shownAt)}</bdi>
              </>
            )}
          </p>
        ) : null}
        <div class="exams-again">
          {view === 'exams' &&
            access &&
            exams &&
            // It stays beside its own "try again", when a failed reading brings a notice.
            (!flagged || tools.last === 'exams-foot') &&
            tools.examButton('exams-foot', true, 'quiet')}
          {tools.examLine('exams-foot')}
        </div>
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
