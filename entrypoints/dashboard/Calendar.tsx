/** A preview of what goes in the calendar file, and the button that makes it in this page. */
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { calendarEvents, fileName, icsText, type CalEvent } from '../../lib/calendar';
import type { Item } from '../../lib/moodle/items';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import type { Tracker } from '../../lib/moodle/tracker';
import { israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import { examSoon, noRoomsYet, type Exam, type Saved } from '../../lib/yedion/schedule';
import { savedState } from '../../lib/tabs';
import { clock, fullDate, Notice, When, YedionLink } from './parts';

interface Props {
  yedion?: { access: boolean; exams?: Saved<Exam> };
  items?: Item[];
  courses?: Tracker['courses'];
  tasksFetchedAt?: number;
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
        <When at={event.at} time={event.allDay ? undefined : clock(event.at)} />
        <span class="cal-title">
          {/* The same text as in the file; isolated, so one part cannot reorder the next. */}
          {event.parts.map(([label, text], i) => (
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
        {event.allDay && <span class="muted">{t('calAllDay')}</span>}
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
  if (!yedion) return <p>{t('loading')}</p>;
  const none = <strong>{t('calNoExams')}</strong>;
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
        {none} {t('nextExamsHint')} <YedionLink />
      </Notice>
    );
  }
  const nothingRead = saved.unreadable && !saved.items.length;
  return (
    <>
      {saved.unreadable && !nothingRead && (
        <Notice text="nextUnreadable">
          <YedionLink />
        </Notice>
      )}
      {exams.old && !saved.unreadable && (
        <Notice text="nextOld">
          <YedionLink />
        </Notice>
      )}
      {!rows &&
        (nothingRead ? (
          <Notice>
            {none} {t('nextUnreadable')} <YedionLink />
          </Notice>
        ) : exams.past ? (
          <Notice>
            {none} {t('nextExamsPast')} {t('nextExamsHint')} <YedionLink />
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
  const { yedion, items, tasksFetchedAt, tasksLoading, tasksError } = props;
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
                {t('calTasks')}
                {items && (
                  <>
                    {' '}
                    (<bdi>{events.tasks.length}</bdi>)
                  </>
                )}
              </h3>
              {events.tasks.length > 0 && <p class="muted">{t('calTasksHint')}</p>}
              {events.overdue && <p class="muted">{t('calOverdue')}</p>}
              {!items && tasksLoading ? (
                <p>{t('loading')}</p>
              ) : (
                tasksError && (
                  <Notice>
                    {!items && <strong>{t('calNoTasks')}</strong>} {t('nextTaskFailed')}
                    {items && tasksFetchedAt !== undefined && (
                      <>
                        {' '}
                        {t('savedData')} {t('updated')} <bdi>{fullDate(tasksFetchedAt)}</bdi>
                      </>
                    )}
                  </Notice>
                )
              )}
              {items && !events.tasks.length && <p>{t('calNoTasks')}</p>}
              <Rows
                labelledBy="cal-tasks"
                name={t('calTasks')}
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
                class="primary"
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
                  {t('calDone')} {t('calTasks')}: <bdi>{done.tasks}</bdi> · {t('calExams')}:{' '}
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
