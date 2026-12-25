import { useState } from 'preact/hooks';
import { dueSoon, relativeTime } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import { filterByDate, type Tab, type Task, type Tasks as Groups } from '../../lib/tabs';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import { Box, Cap, ColHead, dayAndTime, Fold, Group, names, Row, Title, type Look } from './parts';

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

type FoldedProps = { label: string; tasks: Task[]; end?: string; dated: boolean };

function Folded({ label, tasks, end, dated }: FoldedProps) {
  return (
    <Fold label={label} count={tasks.length} fresh={tasks.filter((task) => task.isNew).length}>
      <ul>
        {tasks.map((task) => (
          <TaskRow key={task.key} task={task} end={end} dated={dated} />
        ))}
      </ul>
    </Fold>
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
}

export function Tasks({ look, tab, now, courses, done, listed, unknown, partial }: Props) {
  const graded = (
    <>
      {t('tasksGraded')} <a href="#tests/grades">{t('tabTests')}</a>
    </>
  );
  const all = tab.blocks.flatMap((b) => [
    ...b.late,
    ...b.open,
    ...b.closed,
    ...b.submitted,
    ...b.other,
  ]);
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
  const blocks = !filtering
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
        .filter(
          (b) => b.failed || [b.late, b.open, b.closed, b.submitted, b.other].some((l) => l.length),
        );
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
      {blocks.map((block) => (
        <Group
          key={block.key}
          look={look}
          course={block.course}
          name={block.name}
          aside={block.failed && <span class="pill warn">{t('courseNotLoaded')}</span>}
        >
          {block.failed && <p class="muted line">{t('courseFailed')}</p>}
          <ul>
            {block.late.map((task) => (
              <TaskRow key={task.key} task={task} end={lateMark(task)} dated={filtering} />
            ))}
            {block.open.map((task) => (
              <TaskRow key={task.key} task={task} end={timeLeft(task.due, now)} dated={filtering} />
            ))}
          </ul>
          {block.closed.length > 0 && (
            <Folded label={t('group_closed')} tasks={block.closed} dated={filtering} />
          )}
          {block.submitted.length > 0 && (
            <Folded
              label={t('tasksSubmitted')}
              tasks={block.submitted}
              end={t('statusSubmitted')}
              dated={filtering}
            />
          )}
          {block.other.length > 0 && (
            <Folded label={t('tasksOther')} tasks={block.other} dated={filtering} />
          )}
        </Group>
      ))}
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
