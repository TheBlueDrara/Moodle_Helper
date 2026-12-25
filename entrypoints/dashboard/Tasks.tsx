import { useRef, useState } from 'preact/hooks';
import { dueSoon, relativeTime } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import { filterByDate, type Tab, type Task, type Tasks as Groups } from '../../lib/tabs';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import {
  Box,
  Cap,
  ColHead,
  CourseCard,
  dayAndTime,
  names,
  NewCount,
  Part,
  Row,
  Title,
  useKeptOrder,
  type Look,
} from './parts';

type RowProps = {
  task: Task;
  end?: preact.ComponentChildren;
  /** A date filter is on: a missing date is said. */
  dated?: boolean;
};

function TaskRow({ task, end, dated }: RowProps) {
  const { moved } = task;
  return (
    <Row
      title={
        <Title
          title={task.title}
          url={task.url}
          isNew={task.isNew}
          sub={
            moved && (
              <>
                {t('newDeadline')}. {t('newWas')}{' '}
                <bdi>{moved.was === undefined ? t('newNoDate') : dayAndTime(moved.was)}</bdi>
              </>
            )
          }
        />
      }
      middle={
        (task.due !== undefined || dated) && (
          <>
            <Cap k="reminderTitle" />
            <bdi>{task.due === undefined ? t('dateUnknown') : dayAndTime(task.due)}</bdi>
          </>
        )
      }
      end={end}
    />
  );
}

function timeLeft(due: number | undefined, now: number) {
  if (due === undefined) return null;
  const left = <bdi>{relativeTime(due, now, t('locale'))}</bdi>;
  return dueSoon(due, now) ? <span class="pill warn">◷ {left}</span> : left;
}

const lateMark = (task: Task) => (
  <span class="pill bad">! {t(task.accepted ? 'group_overdue' : 'statusPastDue')}</span>
);

type Block = Tab<Groups>['blocks'][number];

/** The states that have a heading of their own inside a card. */
const DONE = [
  ['closed', 'group_closed', undefined],
  ['submitted', 'tasksSubmitted', 'statusSubmitted'],
  ['other', 'tasksOther', undefined],
] as const;

const tasksIn = (b: Block) => [...b.late, ...b.open, ...b.closed, ...b.submitted, ...b.other];

/** What the closed card says: late work, the next deadline and how many more are open. */
function lines(block: Block, now: number) {
  const { late, open, failed } = block;
  const all = tasksIn(block);
  const fresh = all.filter((task) => task.isNew).length;
  const next = open[0];
  const more = open.length - 1;
  return (
    <>
      <span class="card-line ajar muted">
        {all.length === 1 ? t('tasksCountOne') : `${all.length} ${t('tabTasks')}`}
      </span>
      {failed && (
        <span class="card-line">
          <span class="pill warn">{t('courseNotLoaded')}</span>
          <span class="shut">
            <NewCount n={fresh} />
          </span>
        </span>
      )}
      {late.length > 0 && (
        <span class="card-line shut">
          <span class="pill bad">
            ! <bdi>{late.length}</bdi> {t('lineOverdue')}
          </span>
        </span>
      )}
      {next && (
        <span class="card-next shut">
          {next.due !== undefined && (
            <>
              {timeLeft(next.due, now)}
              {' · '}
            </>
          )}
          <bdi>{next.title}</bdi>
        </span>
      )}
      {!late.length &&
        !next &&
        DONE.map(
          ([state, label]) =>
            block[state].length > 0 && (
              <span key={state} class="card-line shut">
                {t(label)}: <bdi>{block[state].length}</bdi>
              </span>
            ),
        )}
      {!failed && (more > 0 || fresh > 0) && (
        <span class="card-line shut muted">
          {more === 1 && t('tasksMoreOne')}
          {more > 1 && `${t('tasksMore')} ${more} ${t('tasksOpen')}`}
          <NewCount n={fresh} />
        </span>
      )}
    </>
  );
}

interface Props {
  look: Look;
  tab: Tab<Groups>;
  now: number;
  /** The tracker's courses, when it loaded. */
  courses?: number;
  /** Nothing is waiting, and the homework list is good enough to say so. */
  done: boolean;
  /** The homework list was read, its last load worked and it is not old. */
  listed: boolean;
  /** Nothing is shown as waiting, but the list failed or is old. */
  unknown: boolean;
  /** Nothing is shown as waiting, but not everything was checked. */
  partial: boolean;
  /** This tab is the one on screen. */
  shown: boolean;
  /** The courses and the homework list are both in: the order may be fixed. */
  ready: boolean;
}

export function Tasks({
  look,
  tab,
  now,
  courses,
  done,
  listed,
  unknown,
  partial,
  shown,
  ready,
}: Props) {
  const opened = useRef(new Set<string>()).current;
  const graded = (
    <>
      {t('tasksGraded')} <a href="#tests/grades">{t('tabTests')}</a>
    </>
  );
  const all = tab.blocks.flatMap(tasksIn);
  const wasNew = useHeld(all);
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);
  const late = new Set(tab.blocks.flatMap((b) => b.late));
  const open = new Set(tab.blocks.flatMap((b) => b.open));
  const result = filterByDate(all, range, now, 'ahead', (task) => {
    const { due } = task;
    const soon = open.has(task) && due !== undefined && dueSoon(due, now);
    return {
      at: due,
      isNew: wasNew(task),
      keep: late.has(task),
      why: [late.has(task) && 'whyLate', soon && 'whySoon'],
    };
  });
  const { filtering } = result;
  const inRange = new Set(result.shown);
  const fit = (tasks: Task[]) => tasks.filter((task) => inRange.has(task));
  const found = !filtering
    ? tab.blocks
    : tab.blocks
        .map((b) => ({
          ...b,
          late: fit(b.late),
          open: fit(b.open),
          closed: fit(b.closed),
          submitted: fit(b.submitted),
          other: fit(b.other),
        }))
        // A course that did not load still says so.
        .filter((b) => b.failed || tasksIn(b).length);
  const blocks = useKeptOrder(found, shown, ready, JSON.stringify(range));
  return (
    <>
      {courses === undefined && <Box text="coursesNotLoaded" />}
      {courses === 0 && <Box text="noCourses" />}
      {done && (
        <div class="box done">
          <p class="tick" aria-hidden="true">
            ✓
          </p>
          <p class="big">{t('noOpenHomework')}</p>
          <p class="muted">{t('tasksNewHint')}</p>
          <p class="muted">{graded}</p>
        </div>
      )}
      {unknown && courses !== undefined && <Box text="tasksUnknown" />}
      {partial && courses !== undefined && <Box text="tasksPartial" />}
      {all.length > 0 && (
        <DateLine
          label="tasksDate"
          direction="ahead"
          range={range}
          onChange={setRange}
          result={result}
        />
      )}
      <DateStatus filtering={filtering} count={result.shown.length} />
      {!done && blocks.length > 0 && (
        <ColHead titles={['type_assign', 'reminderTitle', 'colState']} />
      )}
      {filtering && result.hidden.length > 0 && !result.shown.length && (
        <Box text="tasksDatesEmpty" />
      )}
      {blocks.length > 0 && (
        <div class="cards">
          {blocks.map((block) => (
            <CourseCard
              key={block.key}
              look={look}
              course={block.course}
              name={block.name}
              id={block.key}
              opened={opened}
              lines={lines(block, now)}
            >
              {block.failed && <p class="muted line">{t('courseFailed')}</p>}
              <ul>
                {block.late.map((task) => (
                  <TaskRow key={task.key} task={task} end={lateMark(task)} dated={filtering} />
                ))}
                {block.open.map((task) => (
                  <TaskRow
                    key={task.key}
                    task={task}
                    end={timeLeft(task.due, now)}
                    dated={filtering}
                  />
                ))}
              </ul>
              {DONE.map(
                ([state, label, end]) =>
                  block[state].length > 0 && (
                    <Part
                      key={state}
                      label={t(label)}
                      count={block[state].length}
                      fresh={block[state].filter((task) => task.isNew).length}
                    >
                      {block[state].map((task) => (
                        <TaskRow key={task.key} task={task} end={end && t(end)} dated={filtering} />
                      ))}
                    </Part>
                  ),
              )}
            </CourseCard>
          ))}
        </div>
      )}
      {!done && courses !== undefined && (
        <div class="foot">
          <p class="muted">
            {listed && !partial && tab.empty.length > 0 && (
              <>
                {t('tasksNone')} {names(tab.empty)}.{' '}
              </>
            )}
            {graded}
          </p>
        </div>
      )}
    </>
  );
}
