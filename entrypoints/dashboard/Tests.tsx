/** מבחנים וציונים: exams, the tests of מידע-נט and everything that has a grade. */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import {
  appealDate,
  appealPassed,
  filterByDate,
  isOfficial,
  savedState,
  TESTS_VIEWS,
  testsView,
  type Dated,
  type Direction,
  type ExamEntry,
  type Graded,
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
  type Exam,
  type Saved,
} from '../../lib/yedion/schedule';
import { saveScore, type Score } from '../../lib/yedion/score';
import type { Test, TestsData } from '../../lib/yedion/yedion';
import { ALL_DATES, DateLine, useHeld } from './DateFilter';
import { getFile, loadExams, type FileState } from './getFile';
import { Needed } from './Needed';
import {
  Box,
  Cap,
  ColHead,
  ConnectBox,
  CourseCard,
  dayAndTime,
  fullDate,
  mediumDay,
  names,
  NewCount,
  Notice,
  Part,
  Row,
  shortDay,
  Title,
  useKeptOrder,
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

const EXAM_LINES: Partial<Record<FileState, string>> = {
  working: 'examsWorking',
  login: 'examsLogin',
  done: 'examsDone',
  failed: 'examsFailed',
};

/** Where an exam button is: by the box and notices, or at the bottom. Test keys have a "|". */
type ExamPlace = 'exams-main' | 'exams-foot';

function PressLine({ state, exams }: { state: FileState; exams?: boolean }) {
  return (
    <p class={state === 'working' || state === 'done' ? 'muted' : 'notice'}>
      {t((exams ? EXAM_LINES[state] : FILE_LINES[state])!)}
      {(state === 'failed' || state === 'missing') && (
        <>
          {' '}
          {exams && `${t('nextExamsHint')} `}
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
const DATE_LINES: Record<TestsView, [label: string, direction: Direction, empty: string]> = {
  all: ['testsDate', 'both', 'testsDatesEmpty'],
  grades: ['gradesDate', 'back', 'gradesDatesEmpty'],
  exams: ['examsDate', 'ahead', 'examsDatesEmpty'],
};

type AnyRow = ExamEntry | Result | Graded;

const rowsOf = ({ exams, tests, tasks }: ReturnType<typeof testsView>[number]): AnyRow[] => [
  ...exams,
  ...tests.shown,
  ...tests.rest,
  ...tasks.shown,
  ...tasks.rest,
];

function datedRow(row: AnyRow, now: number, wasNew: (entry: { key: string }) => boolean): Dated {
  if ('exam' in row) {
    const { exam } = row;
    const changed = Object.values(examChange(exam, now)).some(Boolean);
    return {
      at: exam.start,
      why: [examSoon(exam.start, now) && 'whyExams', changed && 'whyChanged'],
    };
  }
  const isNew = wasNew(row);
  if ('test' in row) {
    // Of מידע-נט: no date. The last day to appeal is not the test's day.
    const open = !appealPassed(row.test.appealBy, now);
    return { isNew, keep: open, why: [open && 'whyAppeal'] };
  }
  return { at: 'work' in row ? row.work.due : row.due, isNew };
}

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

/** The files and the score of tests, and the exam dates. One press and one score form at a time. */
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
    // It stays while it has the focus.
    const timer = setInterval(() => {
      if (!document.activeElement?.matches('[data-line]')) setFile(undefined);
    }, 10_000);
    return () => clearInterval(timer);
  }, [file]);
  // A button that is gone once its press ended passes its focus to the line. Read during the render,
  // while the button is still on screen.
  const pressed = useRef<HTMLElement>(undefined);
  const lost = useRef(false);
  const focused = !!pressed.current && document.activeElement === pressed.current;
  useLayoutEffect(() => {
    if (focused && !pressed.current!.isConnected) lost.current = true;
    if (!lost.current || (file?.state !== 'done' && file?.state !== 'failed')) return;
    lost.current = false;
    if (document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(`[data-line="${file.key}"]`)?.focus();
  });
  const [open, setOpen] = useState<string>();
  // The element to focus once it is on screen: `button:<key>` or `result:<key>`.
  const focusNext = useRef<string | undefined>(undefined);
  const focus = (id: string) => (element: HTMLElement | null) => {
    if (!element || focusNext.current !== id) return;
    focusNext.current = undefined;
    element.focus();
  };

  async function press(
    key: string,
    run: (report: (state: FileState) => void, signal: AbortSignal) => Promise<void>,
  ) {
    if (pressing.current) return;
    pressing.current = true;
    // It may still be watching the page after "done".
    last.current?.abort();
    last.current = new AbortController();
    pressed.current = undefined;
    lost.current = false;
    setFile({ key });
    const report = (state: FileState) => {
      pressing.current = state === 'working' || state === 'login';
      setFile({ key, state });
    };
    await run(report, last.current.signal);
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
          {file?.key === test.key && file.state && <PressLine state={file.state} />}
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

  function examButton(at: ExamPlace, read: boolean, style?: 'primary' | 'quiet') {
    return (
      <button
        type="button"
        class={style}
        aria-disabled={busy}
        onClick={(e) => {
          if (e.detail > 1 || pressing.current) return;
          const button = e.currentTarget;
          void press(at, loadExams);
          pressed.current = button;
        }}
      >
        {t(read ? 'examsUpdate' : 'examsLoad')}
      </button>
    );
  }

  const examLine = (at: ExamPlace) => (
    <div role="status" class="exam-line" data-line={at} tabIndex={-1}>
      {file?.key === at && file.state && <PressLine state={file.state} exams />}
    </div>
  );

  return { buttons, under, examButton, examLine, last: file?.key };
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

function WorkRow({ work, dated }: { work: Graded; dated?: boolean }) {
  return (
    <Row
      title={<Title title={work.title} url={work.url} isNew={work.isNew} plain />}
      middle={
        (work.due !== undefined || dated) && (
          <>
            <Cap k="colDate" />
            <bdi>{work.due === undefined ? t('dateUnknown') : shortDay(work.due)}</bdi>
          </>
        )
      }
      end={<Grade grade={work.grade} max={work.max} />}
    />
  );
}

type ResultProps = { result: Result; course: string; tools: Tools; dated: boolean };

function ResultRow({ result, course, tools, dated }: ResultProps) {
  if ('work' in result) return <WorkRow work={result.work} dated={dated} />;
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
        test.appealBy ? (
          <>
            <span class="sub">{t('columnAppealBy')}</span>
            <bdi>{test.appealBy}</bdi>
          </>
        ) : (
          dated && (
            <>
              <Cap k="colDate" />
              <bdi>{t('dateUnknown')}</bdi>
            </>
          )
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

/** What the notices say is wrong with the saved exams. */
function examState(exams: Saved<Exam> | undefined, now: number) {
  const ahead = (exams?.items ?? []).filter((e) => e.start > now - 86_400_000);
  const state = savedState(exams, ahead, 30, now);
  return { past: state?.past, old: state?.old && !exams!.unreadable };
}

/** What is wrong with the saved tests and exams. `button`: the first notice about exams has it. */
function Problems(props: {
  tests?: TestsData;
  exams?: Saved<Exam>;
  now: number;
  button: ComponentChildren;
}) {
  const { tests, exams, now, button } = props;
  const { past, old } = examState(exams, now);
  return (
    <>
      {tests?.unreadable && (
        <div role="alert" class="notice">
          <p>
            {t('testsUnreadable')} <YedionLink />
          </p>
        </div>
      )}
      {exams?.unreadable && <Notice text="nextUnreadable">{button}</Notice>}
      {past && <Notice text="nextExamsPast">{!exams!.unreadable && button}</Notice>}
      {old && <Notice text="nextOld">{button}</Notice>}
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

const resultRows = ({ tests, tasks }: Block) => ({
  results: [...tests.shown, ...tests.rest],
  works: [...tasks.shown, ...tasks.rest],
});

/** The grades of a course: how many, the new ones by name, and a last day to appeal that is near. */
function gradeLines(block: Block, now: number) {
  const { results, works } = resultRows(block);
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
  const numbers =
    graded.filter((g) => isOfficial(g.grade)).length +
    onExams.filter((test) => isOfficial(test.grade)).length;
  const without = graded.filter((g) => !isOfficial(g.grade)).length;
  const fresh = graded.filter((g) => g.isNew);
  const tests = [...results.flatMap((r) => ('test' in r ? [r.test] : [])), ...onExams];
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
      {grades?.count || (
        <span class="card-line ajar muted">
          {exams === 1 ? t('examsCountOne') : `${exams} ${t('calExams')}`}
        </span>
      )}
      {grades?.urgent}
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
  /** This tab is the one on screen. */
  shown: boolean;
  /** The courses and the saved מידע-נט data are both in: the order may be fixed. */
  ready: boolean;
}

export function Tests(props: Props) {
  const { look, tab, view, now, loaded, courses, access, tests, exams } = props;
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
  const all = viewed.flatMap(rowsOf);
  const wasNew = useHeld(
    tab.blocks.flatMap((b) => [
      ...b.tests.shown,
      ...b.tests.rest,
      ...b.tasks.shown,
      ...b.tasks.rest,
    ]),
  );
  // One choice for the three views, never saved.
  const [range, setRange] = useState(ALL_DATES);
  const [label, direction, empty] = DATE_LINES[view];
  const byDate = (rows: AnyRow[], way: Direction) =>
    filterByDate(rows, range, now, way, (row) => datedRow(row, now, wasNew));
  const result = byDate(all, direction);
  const { filtering } = result;
  const inRange = new Set<AnyRow>(result.shown);
  const fit = <T extends AnyRow>(rows: T[]) => rows.filter((row) => inRange.has(row));
  // While filtering, the older ones are not folded away.
  const found = !filtering
    ? viewed
    : viewed
        .map((b) => ({
          ...b,
          exams: fit(b.exams),
          tests: { shown: fit([...b.tests.shown, ...b.tests.rest]), rest: [] as Result[] },
          tasks: { shown: fit([...b.tasks.shown, ...b.tasks.rest]), rest: [] as Graded[] },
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
    loaded && (view === 'grades' ? tests && !tests.unreadable : exams && !exams.unreadable);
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
      <div class="viewbar">
        <nav class="bar" aria-label={t('testsFilter')}>
          {TESTS_VIEWS.map((id) => {
            const rows = testsView(tab.blocks, id).flatMap(rowsOf);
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
        {t('searchCount')} {rowCount(blocks)}
      </p>
      {noRooms && view !== 'grades' && <p class="rooms">{t('examNoRooms')}</p>}
      {blocks.length > 0 && <ColHead titles={['colName', 'colDate', files ? 'colGrade' : '']} />}
      {blocks.length > 0 && (
        <div class="cards">
          {blocks.map((block) => {
            // The exams filter has every exam in one list.
            const rows = view === 'exams' ? block.exams : block.exams.slice(0, 1);
            const more = view === 'exams' ? [] : block.exams.slice(1);
            const results = block.tests;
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
                <ResultRow
                  key={result.key}
                  result={result}
                  course={block.name}
                  tools={tools}
                  dated={filtering}
                />
              ));
            const works = (list: Graded[]) =>
              list.map((work) => <WorkRow key={work.key} work={work} dated={filtering} />);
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
                {(rows.length > 0 || results.shown.length > 0) && (
                  <div class="part tests-part">
                    {view !== 'exams' && <h3>{t('partTests')}</h3>}
                    <ul>
                      {examRows(rows)}
                      {resultList(results.shown)}
                    </ul>
                  </div>
                )}
                {more.length > 0 && (
                  <Part class="tests-part" label={t('nextMoreExams')} count={more.length}>
                    {examRows(more)}
                  </Part>
                )}
                {results.rest.length > 0 && (
                  <Part
                    class="tests-part"
                    label={`${t('moreIn')} ${t('partTests')}`}
                    count={results.rest.length}
                  >
                    {resultList(results.rest)}
                  </Part>
                )}
                {block.tasks.shown.length > 0 && (
                  <div class="part tasks-part">
                    <h3>{t('tabTasks')}</h3>
                    <ul>{works(block.tasks.shown)}</ul>
                  </div>
                )}
                {block.tasks.rest.length > 0 && (
                  <Part class="tasks-part" label={t('tasksOlder')} count={block.tasks.rest.length}>
                    {works(block.tasks.rest)}
                  </Part>
                )}
              </CourseCard>
            );
          })}
        </div>
      )}
      {all.length > 0 && !blocks.length && <Box text={empty} />}
      {view === 'all' && !viewed.length && allChecked && <Box text="testsEmpty" />}
      {view !== 'all' && !viewed.length && checked && (
        <Box text={view === 'grades' ? 'gradesEmpty' : 'examsEmpty'} />
      )}
      <div class="foot">
        {viewed.length > 0 || Number.isFinite(shownAt) ? (
          <p class="muted">
            {view === 'all' && tab.empty.length > 0 && viewed.length > 0 && (
              <>
                {t('testsNone')} {names(tab.empty)}.{' '}
              </>
            )}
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
