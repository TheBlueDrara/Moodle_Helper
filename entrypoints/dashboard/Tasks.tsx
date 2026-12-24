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
  /** The homework list was read, and its last load worked. */
  listed: boolean;
}

export function Tasks({ look, tab, now, courses, listed }: Props) {
  const empty = courses !== undefined && !tab.blocks.length;
  const graded = (
    <>
      {t('tasksGraded')} <a href="#tests">{t('tabTests')}</a>
    </>
  );
  return (
    <>
      {courses === undefined && <Box text="coursesNotLoaded" />}
      {courses === 0 && <Box text="noCourses" />}
      {tab.blocks.length > 0 && <ColHead titles={['type_assign', 'reminderTitle', 'colState']} />}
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
          {block.other.length > 0 && (
            <Folded label={`${t('moreIn')} ${t('tabTasks')}`} tasks={block.other} />
          )}
        </Group>
      ))}
      {empty && listed ? (
        <div class="box">
          <p>{t('noHomework')}</p>
          <p class="muted">{graded}</p>
        </div>
      ) : (
        courses !== undefined && (
          <div class="foot">
            <p class="muted">
              {tab.empty.length > 0 && (
                <>
                  {t('tasksNone')} {names(tab.empty)}.{' '}
                </>
              )}
              {graded}
            </p>
          </div>
        )
      )}
    </>
  );
}
