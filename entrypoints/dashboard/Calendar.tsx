/** A preview of what goes in the calendar file, and the button that makes it in this page. */
import { Skeleton } from '../../components/Page';
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { calendarEvents, fileName, icsText, type CalEvent } from '../../lib/calendar';
import type { Item } from '../../lib/moodle/items';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import type { Tracker } from '../../lib/moodle/tracker';
import { ownDay, type OwnTask } from '../../lib/ownTasks';
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import { examSoon, noRoomsYet, type Exam, type Saved } from '../../lib/yedion/schedule';
import { savedState } from '../../lib/tabs';
import { clock, fullDate, Notice, When } from './parts';

interface Props {
  /** The view above has the page's primary button. */
  plain?: boolean;
  yedion?: { access: boolean; exams?: Saved<Exam> };
  items?: Item[];
  courses?: Tracker['courses'];
  tasksFetchedAt?: number;
  own?: OwnTask[];
  known?: string[];
  tasksLoading: boolean;
  tasksError?: MoodleErrorCode;
}

function download(events: CalEvent[]) {
  const now = Date.now();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([icsText(events, now)], { type: 'text/calendar;charset=utf-8' }),
  );
  link.download = fileName(now);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function Row({
  event,
  ticked,
  onTick,
  noRooms,
}: {
  event: CalEvent;
  /** Said once under the heading, not on every row. */
  noRooms?: boolean;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
}) {
  const id = `cal-${event.uid}`;
  return (
    <li>
      <input
        type="checkbox"
        id={id}
        checked={ticked}
        onChange={(e) => onTick(e.currentTarget.checked)}
      />
      <label for={id}>
        {event.own ? (
          // With the year when it is another one.
          <>
            <strong>{dayWords(event.at, Date.now(), t('locale')).day}</strong>
            {' · '}
            <bdi>{ownDay(event.at, Date.now())}</bdi>
          </>
        ) : (
          <When at={event.at} time={event.allDay ? undefined : clock(event.at)} />
        )}
        <span class="cal-title">
          {/* The same text as in the file; isolated, so one part cannot reorder the next. */}
          {(event.shown ?? event.parts).map(([label, text], i) => (
            <Fragment key={i}>
              {i > 0 && ' · '}
              {label && `${label} `}
              <bdi>{text}</bdi>
            </Fragment>
          ))}
        </span>
        {event.location !== undefined && (!noRooms || examSoon(event.at, Date.now())) && (
          <span class="muted">
            {event.location ? (
              <>
                {t('nextWhere')} <bdi>{event.location}</bdi>
              </>
            ) : (
              t('examNoRoom')
            )}
          </span>
        )}
        {event.allDay && !event.own && <span class="muted">{t('calAllDay')}</span>}
      </label>
    </li>
  );
}

function Rows(props: {
  labelledBy: string;
  name: string;
  events: CalEvent[];
  unticked: Set<string>;
  noRooms?: boolean;
  onTick: (events: CalEvent[], ticked: boolean) => void;
}) {
  const { events, unticked, onTick } = props;
  if (!events.length) return null;
  const off = events.filter((e) => unticked.has(e.uid)).length;
  return (
    <>
      {events.length > 1 && (
        <label class="cal-all">
          <input
            type="checkbox"
            aria-label={`${t('calAll')}: ${props.name}`}
            checked={!off}
            ref={(box) => {
              if (box) box.indeterminate = off > 0 && off < events.length;
            }}
            onChange={(e) => onTick(events, e.currentTarget.checked)}
          />
          {t('calAll')}
        </label>
      )}
      <ul aria-labelledby={props.labelledBy}>
        {events.map((event) => (
          <Row
            key={event.uid}
            event={event}
            ticked={!unticked.has(event.uid)}
            onTick={(ticked) => onTick([event], ticked)}
            noRooms={props.noRooms}
          />
        ))}
      </ul>
    </>
  );
}

/** Why the file will have no exams, or what is doubtful about the ones shown. */
function ExamNotices(props: {
  yedion?: Props['yedion'];
  exams?: ReturnType<typeof savedState>;
  rows: number;
}) {
  const { yedion, exams, rows } = props;
  if (!yedion) return <Skeleton />;
  const none = <strong>{t('calNoExams')}</strong>;
  // The button that loads them is there.
  const load = <a href="#tests/exams">{t('calLoadExams')}</a>;
  if (!yedion.access) {
    return (
      <Notice>
        {none} <a href="#tests">{t('testsConnect')}</a>
      </Notice>
    );
  }
  const saved = yedion.exams;
  if (!saved || !exams) {
    return (
      <Notice>
        {none} {load}
      </Notice>
    );
  }
  const nothingRead = saved.unreadable && !saved.items.length;
  return (
    <>
      {saved.unreadable && !nothingRead && <Notice text="nextUnreadable">{load}</Notice>}
      {exams.old && !saved.unreadable && <Notice text="nextOld">{load}</Notice>}
      {!rows &&
        (nothingRead ? (
          <Notice>
            {none} {t('nextUnreadable')} {load}
          </Notice>
        ) : exams.past ? (
          <Notice>
            {none} {t('nextExamsPast')} {load}
          </Notice>
        ) : (
          <Notice>
            {none} {t('nextNoExams')} {t('testsReadAt')} <bdi>{fullDate(saved.readAt)}</bdi>
          </Notice>
        ))}
    </>
  );
}

export function Calendar(props: Props) {
  const { yedion, items, tasksFetchedAt, tasksLoading, tasksError, plain } = props;
  const now = Date.now();
  const ahead = (yedion?.exams?.items ?? [])
    .filter((e) => israelDay(e.start) >= israelDay(now))
    .sort((a, b) => a.start - b.start);
  const exams = savedState(yedion?.exams, ahead, 30, now);
  // What was unticked, not what was ticked: an item that arrives later starts ticked.
  const [unticked, setUnticked] = useState(new Set<string>());
  const [done, setDone] = useState<{ tasks: number; exams: number }>();
  const events = calendarEvents(
    {
      items,
      courses: props.courses,
      tasksFetchedAt,
      own: props.own,
      known: props.known,
      exams: yedion?.exams,
      // Never from a disconnected מידע-נט.
      upcoming: yedion?.access ? ahead : [],
      now,
    },
    t,
  );
  const ticked = (list: CalEvent[]) => list.filter((e) => !unticked.has(e.uid));
  const noRooms = !!yedion?.access && noRoomsYet(ahead);
  const chosen = { tasks: ticked(events.tasks), exams: ticked(events.exams) };
  const count = chosen.tasks.length + chosen.exams.length;
  const any = events.tasks.length + events.exams.length > 0;
  const mine = events.tasks.length - events.fromMoodle;
  const tasksName = t(props.own?.some((task) => !task.done) ? 'calTasksOwn' : 'calTasks');
  const noTasks = t(mine ? 'calNoMoodleTasks' : 'calNoTasks');
  // Saving now could save data that is about to be replaced.
  const busy = tasksLoading || !yedion;

  function tick(list: CalEvent[], on: boolean) {
    const next = new Set(unticked);
    for (const { uid } of list) {
      if (on) next.delete(uid);
      else next.add(uid);
    }
    setUnticked(next);
    setDone(undefined);
  }

  return (
    <section class="foot calendar-fold">
      <details>
        <summary>{t('calTitle')}</summary>
        <div class="calendar">
          <p>{t('calIntro')}</p>
          <div class="two">
            <div>
              <h3 id="cal-tasks">
                {tasksName}
                {(items || mine > 0) && (
                  <>
                    {' '}
                    (<bdi>{events.tasks.length}</bdi>)
                  </>
                )}
              </h3>
              {events.fromMoodle > 0 && <p class="muted">{t('calTasksHint')}</p>}
              {events.overdue && <p class="muted">{t('calOverdue')}</p>}
              {mine > 0 && <p class="muted">{t('calOwnAllDay')}</p>}
              {!items && tasksLoading ? (
                <Skeleton />
              ) : (
                tasksError && (
                  <Notice>
                    {!items && <strong>{noTasks}</strong>} {t('nextTaskFailed')}
                    {items && tasksFetchedAt !== undefined && (
                      <>
                        {' '}
                        {t('savedData')} {t('updated')} <bdi>{fullDate(tasksFetchedAt)}</bdi>
                      </>
                    )}
                  </Notice>
                )
              )}
              {items && !events.fromMoodle && <p>{noTasks}</p>}
              <Rows
                labelledBy="cal-tasks"
                name={tasksName}
                events={events.tasks}
                unticked={unticked}
                onTick={tick}
              />
            </div>
            <div>
              <h3 id="cal-exams">
                {t('calExams')}
                {yedion && (
                  <>
                    {' '}
                    (<bdi>{events.exams.length}</bdi>)
                  </>
                )}
              </h3>
              {noRooms && <p class="rooms">{t('examNoRooms')}</p>}
              <ExamNotices yedion={yedion} exams={exams} rows={events.exams.length} />
              <Rows
                labelledBy="cal-exams"
                name={t('calExams')}
                events={events.exams}
                unticked={unticked}
                noRooms={noRooms}
                onTick={tick}
              />
              {events.exams.length > 0 && (
                <p class="muted">
                  {t('testsReadAt')} <bdi>{fullDate(yedion!.exams!.readAt)}</bdi>
                </p>
              )}
            </div>
          </div>
          {(any || busy) && (
            <>
              {any && <p class="muted">{t('calNotIncluded')}</p>}
              <button
                type="button"
                class={plain ? 'cal-save' : 'cal-save primary'}
                disabled={busy || !count}
                onClick={(e) => {
                  // The second click of a double click must not save a second file.
                  if (e.detail > 1) return;
                  download([...chosen.tasks, ...chosen.exams]);
                  setDone({ tasks: chosen.tasks.length, exams: chosen.exams.length });
                }}
              >
                {busy ? (
                  t('loading')
                ) : (
                  <>
                    {t('calDownload')} (<bdi>{count}</bdi>)
                  </>
                )}
              </button>
            </>
          )}
          <div role="status">
            {done && any && (
              <>
                <p>
                  {t('calDone')} {tasksName}: <bdi>{done.tasks}</bdi> · {t('calExams')}:{' '}
                  <bdi>{done.exams}</bdi>
                </p>
                <p>
                  {t('calGoogle')}{' '}
                  <a href="https://calendar.google.com/" target="_blank" rel="noreferrer">
                    {t('calGoogleLink')}
                  </a>
                </p>
                <p class="muted">{t('calTip')}</p>
              </>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
