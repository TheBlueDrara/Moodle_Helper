import { Icon } from '../../components/Icon';
import { useRef, useState } from 'preact/hooks';
import { dueSoon, relativeTime } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import {
  filterByDate,
  type Course,
  type Tab,
  type Task,
  type Tasks as Groups,
} from '../../lib/tabs';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import {
  Box,
  CalmCards,
  Cap,
  ColHead,
  CourseCard,
  dayAndTime,
  NewCount,
  Part,
  Row,
  Title,
  useKeptOrder,
  type Look,
} from './parts';
import { useHandIn } from './HandIn';
import { ownLeft, useOwnTasks } from './OwnTasks';

type RowProps = {
  task: Task;
  end?: preact.ComponentChildren;
  under?: preact.ComponentChildren;
};

function TaskRow({ task, end, under }: RowProps) {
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
      under={under}
    />
  );
}

function timeLeft(due: number | undefined, now: number) {
  if (due === undefined) return null;
  const left = <bdi>{relativeTime(due, now, t('locale'))}</bdi>;
  return dueSoon(due, now) ? (
    <span class="pill warn">
      <Icon name="clock" />
      {left}
    </span>
  ) : (
    left
  );
}

// Beside the hand-in button, "still possible to hand in" would be said twice.
const lateKey = (task: Task) =>
  !task.accepted ? 'statusPastDue' : task.module === 'assign' ? 'lineOverdue' : 'group_overdue';
const lateMark = (task: Task) => (
  <span class="pill bad">
    <Icon name="circle-alert" />
    {t(lateKey(task))}
  </span>
);

type Block = Tab<Groups>['blocks'][number];

/** The states that have a heading of their own inside a card. */
const DONE = [
  ['closed', 'group_closed', undefined],
  ['submitted', 'tasksSubmitted', 'statusSubmitted'],
  ['other', 'tasksOther', undefined],
  ['ownDone', 'ownDoneTitle', undefined],
] as const;

const tasksIn = (b: Block) => [
  ...b.late,
  ...b.open,
  ...b.closed,
  ...b.submitted,
  ...b.other,
  ...b.ownDone,
];

/** Marked as done and still in its old place. */
const ticked = (task: Task) => task.own?.done !== undefined;
const waiting = (task: Task) => !ticked(task);

/** What the closed card says: late work, the next deadline and how many more are open. */
function lines(block: Block, now: number, handed: (task: Task) => boolean) {
  const { failed } = block;
  const left = (task: Task) => waiting(task) && !handed(task);
  const late = block.late.filter(left);
  const open = block.open.filter(left);
  const lateOwn = late.filter((task) => task.own).length;
  const lateMoodle = late.length - lateOwn;
  const all = tasksIn(block);
  const own = all.filter((task) => task.own).length;
  const moodle = all.length - own;
  const count = [
    moodle > 0 && (moodle === 1 ? t('tasksCountOne') : `${moodle} ${t('tabTasks')}`),
    own > 0 && (own === 1 ? t('ownCountOne') : `${own} ${t('ownCount')}`),
  ];
  const fresh = all.filter((task) => task.isNew).length;
  const next = open[0];
  const more = open.length - 1;
  const justDone = [...block.late, ...block.open].filter(ticked).length;
  const justHanded = [...block.late, ...block.open].filter(handed).length;
  return (
    <>
      <span class="card-line ajar muted">{count.filter(Boolean).join(' · ')}</span>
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
          {lateMoodle > 0 && (
            <span class="pill bad">
              <Icon name="circle-alert" />
              <bdi>{lateMoodle}</bdi> {t('lineOverdue')}
            </span>
          )}{' '}
          {lateOwn > 0 && (
            <span class="pill bad">
              <Icon name="circle-alert" />
              {lateOwn === 1 ? (
                t('ownLateOne')
              ) : (
                <>
                  <bdi>{lateOwn}</bdi> {t('ownLateMany')}
                </>
              )}
            </span>
          )}
        </span>
      )}
      {next && (
        <span class="card-next shut">
          {next.due !== undefined && (
            <>
              {next.own ? ownLeft(next.due, now) : timeLeft(next.due, now)}
              {' · '}
            </>
          )}
          {next.own && `${t('ownPrefix')} `}
          <bdi>{next.title}</bdi>
        </span>
      )}
      {!late.length &&
        !next &&
        DONE.map(([state, label]) => {
          const moved = { ownDone: justDone, submitted: justHanded, closed: 0, other: 0 };
          const n = block[state].length + moved[state];
          return (
            n > 0 && (
              <span key={state} class="card-line shut">
                {t(label)}: <bdi>{n}</bdi>
              </span>
            )
          );
        })}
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
  courses?: Course[];
  /** An own task was marked as done. */
  onDone: (id: number) => void;
  /** Nothing is waiting, and the homework list is good enough to say so. */
  done: boolean;
  /** The homework list was read, its last load worked and it is not old. */
  listed: boolean;
  /** Nothing is shown as waiting, but the list failed or is old. */
  unknown: boolean;
  /** Nothing is shown as waiting, but not everything was checked. */
  partial: boolean;
  /** A file was handed in: the homework list is old now. */
  onHandedIn: () => void;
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
  onDone,
  onHandedIn,
  done: allDone,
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
  const hand = useHandIn({ baseUrl: look.baseUrl, shown, onHandedIn });
  const held = hand.hold(tab.blocks);
  const all = held.flatMap(tasksIn);
  // The box would push a just-ticked row down, away from the mouse.
  const done =
    allDone &&
    !hand.holding &&
    !all.some((task) => ticked(task) && !tab.blocks.some((b) => b.ownDone.includes(task)));
  const wasNew = useHeld(all);
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);
  const late = new Set(held.flatMap((b) => b.late));
  const open = new Set(held.flatMap((b) => b.open));
  const result = filterByDate(all, range, now, 'ahead', (task) => {
    const { due } = task;
    const soon = open.has(task) && waiting(task) && due !== undefined && dueSoon(due, now);
    return {
      at: due,
      isNew: wasNew(task),
      keep: late.has(task) || task.key === hand.openKey,
      why: [late.has(task) && waiting(task) && 'whyLate', soon && 'whySoon'],
    };
  });
  const { filtering } = result;
  const inRange = new Set(result.shown);
  const fit = (tasks: Task[]) => tasks.filter((task) => inRange.has(task));
  const found = !filtering
    ? held
    : held
        .map((b) => ({
          ...b,
          late: fit(b.late),
          open: fit(b.open),
          closed: fit(b.closed),
          submitted: fit(b.submitted),
          other: fit(b.other),
          ownDone: fit(b.ownDone),
        }))
        // A course that did not load still says so.
        .filter((b) => b.failed || tasksIn(b).length);
  const blocks = useKeptOrder(found, shown, ready, JSON.stringify(range));
  const own = useOwnTasks({
    baseUrl: look.baseUrl,
    now,
    courses,
    blocks: held,
    onScreen: blocks.flatMap(tasksIn),
    inDates: (at) => filterByDate([at], range, now, 'ahead', () => ({ at })).shown.length > 0,
    onDone,
    // One primary button: a panel with its own takes it from the page's.
    plain: hand.openKey !== undefined,
  });
  const taskRow = (task: Task, block: Block, end?: preact.ComponentChildren) =>
    task.own ? (
      own.row(task)
    ) : (
      <TaskRow key={task.key} task={task} {...hand.row(task, block, end)} />
    );
  return (
    <>
      {courses === undefined && <Box text="coursesNotLoaded" />}
      {courses?.length === 0 && <Box text="noCourses" />}
      {(own.button || all.length > 0) && (
        <div class="viewbar">
          {own.button}
          {all.length > 0 && (
            <DateLine
              label="tasksDate"
              direction="ahead"
              range={range}
              onChange={setRange}
              result={result}
            />
          )}
        </div>
      )}
      <DateStatus filtering={filtering} count={result.shown.length} />
      {own.status}
      {hand.status}
      {own.top}
      {done && (
        <div class="box done">
          <p class="tick">
            <Icon name="check" />
          </p>
          <p class="big">{t('noOpenHomework')}</p>
          <p class="muted">{t('tasksNewHint')}</p>
          <p class="muted">{graded}</p>
        </div>
      )}
      {unknown && courses !== undefined && <Box text="tasksUnknown" />}
      {partial && courses !== undefined && <Box text="tasksPartial" />}
      {!done && blocks.length > 0 && <ColHead titles={['type_assign', 'colDue', 'colState']} />}
      {filtering && result.hidden.length > 0 && !result.shown.length && <Box text="datesEmpty" />}
      {blocks.length > 0 && (
        <div class="cards">
          {blocks.map((block) => (
            <CourseCard
              key={block.key}
              look={look}
              course={block.course}
              name={block.name}
              gone={block.gone}
              id={block.key}
              opened={opened}
              lines={lines(block, now, hand.done)}
            >
              {block.failed && <p class="muted line">{t('courseFailed')}</p>}
              {block.gone && <p class="muted line">{t('ownGone')}</p>}
              <ul>
                {block.late.map((task) => taskRow(task, block, lateMark(task)))}
                {block.open.map((task) => taskRow(task, block, timeLeft(task.due, now)))}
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
                      {block[state].map((task) => taskRow(task, block, end && t(end)))}
                    </Part>
                  ),
              )}
            </CourseCard>
          ))}
          {!done && !filtering && listed && !partial && (
            <CalmCards look={look} courses={tab.empty} text="tasksNone" />
          )}
        </div>
      )}
      {!done && courses !== undefined && (
        <div class="foot">
          <p class="muted">{graded}</p>
        </div>
      )}
    </>
  );
}
