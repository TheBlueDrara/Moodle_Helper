import { dueSoon, relativeTime } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import type { Tab, Task, Tasks as Groups } from '../../lib/tabs';
import { Box, Cap, ColHead, dayAndTime, Fold, Group, names, Row, Title, type Look } from './parts';

function TaskRow({ task, end }: { task: Task; end?: preact.ComponentChildren }) {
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
        task.due !== undefined && (
          <>
            <Cap k="reminderTitle" />
            <bdi>{dayAndTime(task.due)}</bdi>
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

const late = (task: Task) => (
  <span class="pill bad">! {t(task.accepted ? 'group_overdue' : 'statusPastDue')}</span>
);

function Folded({ label, tasks, end }: { label: string; tasks: Task[]; end?: string }) {
  return (
    <Fold label={label} count={tasks.length} fresh={tasks.filter((task) => task.isNew).length}>
      <ul>
        {tasks.map((task) => (
          <TaskRow key={task.key} task={task} end={end} />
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
      {!done && tab.blocks.length > 0 && (
        <ColHead titles={['type_assign', 'reminderTitle', 'colState']} />
      )}
      {tab.blocks.map((block) => (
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
              <TaskRow key={task.key} task={task} end={late(task)} />
            ))}
            {block.open.map((task) => (
              <TaskRow key={task.key} task={task} end={timeLeft(task.due, now)} />
            ))}
          </ul>
          {block.closed.length > 0 && <Folded label={t('group_closed')} tasks={block.closed} />}
          {block.submitted.length > 0 && (
            <Folded
              label={t('tasksSubmitted')}
              tasks={block.submitted}
              end={t('statusSubmitted')}
            />
          )}
          {block.other.length > 0 && <Folded label={t('tasksOther')} tasks={block.other} />}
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
