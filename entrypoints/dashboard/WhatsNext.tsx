import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { israelDay } from '../../lib/israelTime';
import type { Item } from '../../lib/moodle/items';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import type { Tracker } from '../../lib/moodle/tracker';
import { chooseNext } from '../../lib/next';
import { t } from '../../lib/page';
import type { Exam, Lesson, Saved } from '../../lib/yedion/schedule';
import { useYedion, YedionLink } from './Tests';

const ZONE = 'Asia/Jerusalem';

async function readSaved() {
  const { lessons, exams } = await browser.storage.local.get(['lessons', 'exams']);
  return { lessons: lessons as Saved<Lesson> | undefined, exams: exams as Saved<Exam> | undefined };
}

const clock = (at: number) =>
  new Intl.DateTimeFormat(t('locale'), {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);

const fullDate = (at: number) =>
  new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium', timeStyle: 'short' }).format(at);

/** "Tomorrow · Thu, 24 Dec", and the time when there is one. */
function When(props: { at: number; time?: string; running?: boolean }) {
  const { at, time, running } = props;
  const days = israelDay(at) - israelDay(Date.now());
  return (
    <>
      <strong>
        {running
          ? t('meetingNow')
          : new Intl.RelativeTimeFormat(t('locale'), { numeric: 'auto' }).format(days, 'day')}
      </strong>
      {' · '}
      <bdi>
        {new Intl.DateTimeFormat(t('locale'), {
          timeZone: ZONE,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(at)}
      </bdi>
      {time && (
        <>
          {' '}
          <bdi dir="ltr">{time}</bdi>
        </>
      )}
    </>
  );
}

function Room({ room }: { room: string }) {
  return room ? (
    <div class="muted">
      {t('nextWhere')} <bdi>{room}</bdi>
    </div>
  ) : null;
}

function LessonRow(lesson: Lesson) {
  return (
    <li>
      <When
        at={lesson.start}
        time={`${clock(lesson.start)}–${clock(lesson.end)}`}
        running={lesson.start <= Date.now()}
      />
      <div>
        <bdi>{lesson.title}</bdi>
      </div>
      <Room room={lesson.room} />
    </li>
  );
}

function ExamRow(exam: Exam) {
  return (
    <li>
      <When at={exam.start} time={exam.timed ? clock(exam.start) : undefined} />
      <div>
        <bdi>{exam.course}</bdi>
      </div>
      <div class="muted">
        <bdi>{exam.type}</bdi>
        {exam.sitting && (
          <>
            {' · '}
            {t('nextSitting')} <bdi>{exam.sitting}</bdi>
          </>
        )}
      </div>
      <Room room={exam.room} />
    </li>
  );
}

function Linked({ url, title, course }: { url: string; title: string; course: string }) {
  return (
    <>
      <div>
        <a href={url} target="_blank" rel="noreferrer" dir="auto">
          {title}
        </a>
      </div>
      <div class="muted">
        <bdi>{course}</bdi>
      </div>
    </>
  );
}

function TaskRow(item: Item) {
  return (
    <li key={item.id}>
      <When at={item.at} time={clock(item.at)} />
      <Linked url={item.url} title={item.title} course={item.course.name} />
    </li>
  );
}

function Notice({ text, children }: { text: string; children?: ComponentChildren }) {
  return (
    <div class="notice">
      <p>
        {t(text)} {children}
      </p>
    </div>
  );
}

/** A lessons or exams group: what is wrong with the saved data, the rows, and when it was read. */
function Yedion(props: {
  title: string;
  hint: string;
  empty: string;
  pastText: string;
  saved?: Saved<unknown>;
  chosen?: { past: boolean; old: boolean };
  more: number;
  moreTitle: string;
  rows: ComponentChildren;
  moreRows: ComponentChildren;
  pastHint?: string;
}) {
  const { saved, chosen } = props;
  return (
    <div>
      <h3>{t(props.title)}</h3>
      {!saved || !chosen ? (
        <>
          <p>{t(props.hint)}</p>
          <YedionLink />
        </>
      ) : (
        <>
          {saved.unreadable && (
            <Notice text="nextUnreadable">
              <YedionLink />
            </Notice>
          )}
          {chosen.past && (
            <Notice text={props.pastText}>
              {props.pastHint && `${t(props.pastHint)} `}
              <YedionLink />
            </Notice>
          )}
          {chosen.old && !saved.unreadable && (
            <Notice text="nextOld">
              <YedionLink />
            </Notice>
          )}
          {!saved.items.length && !saved.unreadable && <p>{t(props.empty)}</p>}
          <ul>{props.rows}</ul>
          {props.more > 0 && (
            <details>
              <summary>
                {t(props.moreTitle)} (<bdi>{props.more}</bdi>)
              </summary>
              <ul>{props.moreRows}</ul>
            </details>
          )}
          {(saved.items.length > 0 || !saved.unreadable) && (
            <p class="muted">
              {t('testsReadAt')} <bdi>{fullDate(saved.readAt)}</bdi>
            </p>
          )}
        </>
      )}
    </div>
  );
}

interface Props {
  baseUrl: string;
  tracker?: Tracker;
  trackerLoading: boolean;
  items?: Item[];
  tasksFetchedAt?: number;
  tasksLoading: boolean;
  tasksError?: MoodleErrorCode;
}

export function WhatsNext(props: Props) {
  const { baseUrl, tracker, items, tasksFetchedAt, tasksLoading, tasksError } = props;
  const yedion = useYedion(readSaved);
  // A tab left open overnight must not still say "tomorrow".
  const [, setShown] = useState(0);
  useEffect(() => {
    const shown = () => setShown((n) => n + 1);
    document.addEventListener('visibilitychange', shown);
    return () => document.removeEventListener('visibilitychange', shown);
  }, []);

  const { lessons, exams, task, overdue, marathons } = chooseNext(
    { lessons: yedion?.lessons, exams: yedion?.exams, items, courses: tracker?.courses },
    Date.now(),
  );
  const courses = tracker?.courses;
  // Data saved by an older version has no marathons: not checked, unless the answer is on its way.
  const unchecked =
    !(props.trackerLoading && !courses?.some((c) => c.marathons)) &&
    (!courses || courses.some((c) => c.gradePostsFailed || !c.marathons));

  return (
    <section class="next card">
      <h2>{t('whatsNext')}</h2>
      <div class="next-grid">
        {yedion?.access && (
          <Yedion
            title="nextLesson"
            hint="nextLessonsHint"
            empty="nextNoLessons"
            pastText="nextLessonsPast"
            saved={yedion.lessons}
            chosen={lessons}
            rows={lessons?.next.map((l) => (
              <LessonRow key={`${l.start} ${l.title}`} {...l} />
            ))}
            more={lessons?.more.length ?? 0}
            moreTitle="nextMoreLessons"
            moreRows={lessons?.more.map((l) => (
              <LessonRow key={`${l.start} ${l.title}`} {...l} />
            ))}
          />
        )}
        <div>
          <h3>{t('nextTask')}</h3>
          {tasksError && (
            <Notice text="nextTaskFailed">
              {(task || overdue.length > 0) && tasksFetchedAt !== undefined && (
                <>
                  {t('savedData')} {t('updated')} <bdi>{fullDate(tasksFetchedAt)}</bdi>
                </>
              )}
            </Notice>
          )}
          {!items && tasksLoading && <p>{t('loading')}</p>}
          {items && !tasksError && !task && !overdue.length && <p>{t('noHomework')}</p>}
          {task && (
            <ul>
              <TaskRow {...task} />
            </ul>
          )}
          {overdue.length > 0 && (
            <details open={!task}>
              <summary>
                {t('group_overdue')} (<bdi>{overdue.length}</bdi>)
              </summary>
              <ul>{overdue.map(TaskRow)}</ul>
            </details>
          )}
        </div>
        {yedion?.access && (
          <Yedion
            title="nextExam"
            hint="nextExamsHint"
            empty="nextNoExams"
            pastText="nextExamsPast"
            pastHint="nextExamsHint"
            saved={yedion.exams}
            chosen={exams}
            rows={exams?.next && <ExamRow {...exams.next} />}
            more={exams?.more.length ?? 0}
            moreTitle="nextMoreExams"
            moreRows={exams?.more.map((e) => (
              <ExamRow key={`${e.start} ${e.course} ${e.type}`} {...e} />
            ))}
          />
        )}
        {(marathons.length > 0 || unchecked) && (
          <div>
            <h3>{t('nextMarathons')}</h3>
            {unchecked && <Notice text="nextMarathonsUnchecked" />}
            {marathons.length > 0 && (
              <>
                <ul>
                  {marathons.map((m) => (
                    <li key={m.id}>
                      {m.date === undefined ? (
                        <strong>{t('nextDateInPost')}</strong>
                      ) : (
                        <When at={m.date} />
                      )}
                      <Linked
                        url={`${baseUrl}/mod/forum/discuss.php?d=${m.id}`}
                        title={m.title}
                        course={m.course.name}
                      />
                    </li>
                  ))}
                </ul>
                <p class="muted">{t('nextMarathonsHint')}</p>
              </>
            )}
          </div>
        )}
      </div>
      {yedion && !yedion.access && (
        <p>
          {t('nextConnect')} <a href="#tests">{t('testsConnect')}</a>
        </p>
      )}
    </section>
  );
}
