/** The next lesson and the next exam, for someone who connected מידע-נט. */
import { CourseMark } from '../../components/CourseMark';
import { Icon } from '../../components/Icon';
import type { ComponentChildren } from 'preact';
import { ChangeLink } from '../../components/Page';
import { colorClass } from '../../lib/courseColor';
import { onlyNamesCourse } from '../../lib/courseName';
import { dayAndTime, dayWords, israelDate, israelDay } from '../../lib/israelTime';
import type { Item } from '../../lib/moodle/items';
import { withFinished, type Tracker } from '../../lib/moodle/tracker';
import { t } from '../../lib/page';
import { joinUrl } from '../../lib/zoomLink';
import { ToldSource } from '../../components/ToldSource';
import type { SearchList } from '../../lib/moodle/search';
import { buildTabs, savedState, type Course } from '../../lib/tabs';
import {
  examMark,
  examSoon,
  knownRoom,
  type Exam,
  type Lesson,
  type Saved,
} from '../../lib/yedion/schedule';

/** A bare number beside a date reads as an hour. */
const place = (room = '') => (room && !room.includes(' ') ? `${t('nextWhere')} ${room}` : room);

const HOUR = { hour: '2-digit', minute: '2-digit' } as const;
const DATE = { weekday: 'short', day: 'numeric', month: 'short' } as const;

interface Props {
  baseUrl: string;
  saved: {
    lessons?: Saved<Lesson>;
    exams?: Saved<Exam>;
    /** For the board posts. */
    tracker?: Tracker;
    colors: Record<number, number>;
    known: string[];
    /** The saved list of the courses' items: the Zoom links. */
    files?: SearchList['courses'];
  };
  items?: Item[];
  /** When the homework list was loaded. */
  itemsAt?: number;
  /** With their short names. */
  courses: Course[];
  now: number;
  /** The popup's own row of a Zoom meeting. */
  meetingRow: (item: Item) => ComponentChildren;
}

export function Next({ baseUrl, saved, items, itemsAt, courses, now, meetingRow }: Props) {
  const { lessons, exams, tracker, colors, known, files } = saved;
  const dashboard = browser.runtime.getURL('/dashboard.html');
  const tracked = tracker && withFinished(tracker, items && { items, fetchedAt: itemsAt! });
  // The dashboard's top line, so that both merge a lesson with its Zoom meeting alike.
  const { lesson, exam, told } = buildTabs(
    {
      baseUrl,
      courses: courses.map((c) => {
        const own = tracked?.find((saved) => saved.id === c.id);
        return { ...c, activities: own?.activities ?? [], posts: own?.posts };
      }),
      items,
      lessons,
      exams,
      files,
      news: [],
      known,
    },
    now,
  ).line;
  const lessonState = savedState(
    lessons,
    (lessons?.items ?? []).filter((l) => l.end > now),
    7,
    now,
  );
  const examState = savedState(
    exams,
    (exams?.items ?? []).filter((e) => israelDay(e.start) >= israelDay(now)),
    30,
    now,
  );
  const oldLessons = !!(lessons?.unreadable || lessonState?.old);
  const stale = oldLessons || !!(exams?.unreadable || examState?.old);

  const row = (
    it: { course?: Course; name: string },
    href: string,
    at: number,
    timed: boolean,
    side: ComponentChildren,
    more: string[],
    extra?: string,
    mark?: ComponentChildren,
    below?: ComponentChildren,
  ) => (
    <ul>
      <li>
        <a
          class={`item ${it.course ? colorClass(colors, it.course.id) : ''}`}
          href={href}
          title={[it.course?.fullName, extra].filter(Boolean).join(' · ') || undefined}
          target="_blank"
          rel="noreferrer"
        >
          <b>
            {it.course && <CourseMark colour={colorClass(colors, it.course.id)} />}
            <bdi>{it.course?.name ?? it.name}</bdi>
          </b>
          {side}
          <span class="muted">
            <time dateTime={new Date(at).toISOString()}>
              {timed ? dayAndTime(at, t('locale')) : israelDate(at, t('locale'), DATE)}
            </time>
            {more.filter(Boolean).map((text) => (
              <span key={text}>
                {' · '}
                <bdi>{text}</bdi>
              </span>
            ))}
            {mark && <> {mark}</>}
          </span>
        </a>
        {below}
      </li>
    </ul>
  );
  const day = (at: number) => <bdi>{dayWords(at, now, t('locale')).day}</bdi>;
  const quiet = (hash: string, what: string, waits: string) => (
    <p class="muted">
      <a href={`${dashboard}#${hash}`} target="_blank">
        {t(what)} {t(waits)}.
      </a>
    </p>
  );
  /** Only a Zoom meeting, with no lesson in the timetable at that time. */
  const alone = lesson && items?.find((i) => lesson.entry.key === `zoom-${i.id}`);
  // A title that says more than the course stays at hand: it may tell this meeting apart.
  const meeting = items?.find((i) => i.kind === 'meeting' && i.url === lesson?.entry.url);
  const name = lesson?.course?.name ?? lesson?.name ?? '';
  const extra = meeting && !onlyNamesCourse(meeting.title, name) ? meeting.title : undefined;
  const soon = exam && examSoon(exam.entry.exam.start, now);
  const mark = exam && examMark(exam.entry.exam, now);
  // Outside the card's link: it leads somewhere else.
  const changed = lesson?.entry.change && (
    <p class="change-line">
      <ChangeLink change={lesson.entry.change} />
    </p>
  );

  // Which link is not certain: the row leads to the timetable, and the course page has its own.
  const zoom = lesson?.entry;
  const zoomPage = zoom?.page && (
    <p class="change-line">
      <a href={zoom.url} target="_blank" rel="noreferrer" aria-label={`${t('zoomPage')}: ${name}`}>
        {t('zoomPage')}
      </a>
    </p>
  );
  const link = zoom?.url && !zoom.page ? joinUrl(zoom.url) : undefined;

  return (
    <>
      {lessons
        ? lessonState!.past && <p class="muted">{t('nextLessonsPast')}</p>
        : quiet('week', 'nextLesson', 'lessonWaits')}
      {alone && (
        <section>
          <h2>{t('nextMeeting')}</h2>
          {meetingRow(alone)}
          {changed}
        </section>
      )}
      {lesson && !alone && (
        <section>
          <h2>{t('nextLesson')}</h2>
          {row(
            lesson,
            link ?? `${dashboard}#week`,
            lesson.entry.start,
            true,
            lesson.entry.running ? (
              <span class="pill now-on">{t('meetingNow')}</span>
            ) : (
              <span class="rel">{day(lesson.entry.start)}</span>
            ),
            [
              place(lesson.entry.room),
              link ? t('zoomLink') : lesson.entry.zoom && !lesson.entry.url ? 'Zoom' : '',
            ],
            extra,
            undefined,
            <>
              {zoomPage}
              {changed}
            </>,
          )}
        </section>
      )}
      {exams
        ? examState!.past && <p class="muted">{t('nextExamsPast')}</p>
        : quiet('tests', 'nextExam', 'examWaits')}
      {told && (
        <section>
          <h2>{t('nextExam')}</h2>
          {row(
            { course: told.course, name: told.course.name },
            told.url,
            told.start,
            false,
            examSoon(told.start, now) ? (
              <span class="pill warn">
                <Icon name="clock" />
                {day(told.start)}
              </span>
            ) : (
              <span class="rel">{day(told.start)}</span>
            ),
            [
              told.name,
              told.timed ? `${t('toldBy')} ${israelDate(told.start, t('locale'), HOUR)}` : '',
            ],
            undefined,
            <ToldSource test={told} />,
          )}
        </section>
      )}
      {exam && (
        <section>
          <h2>{t('nextExam')}</h2>
          {row(
            exam,
            `${dashboard}#tests/exams`,
            exam.entry.exam.start,
            exam.entry.exam.timed,
            soon ? (
              <span class="pill warn">
                <Icon name="clock" />
                {day(exam.entry.exam.start)}
              </span>
            ) : (
              <span class="rel">{day(exam.entry.exam.start)}</span>
            ),
            [place(knownRoom(exam.entry.exam.room)) || (soon ? t('roomNotSet') : '')],
            undefined,
            mark && <span class="pill warn">{t(mark)}</span>,
          )}
        </section>
      )}
      {stale && (
        <div class="notice">
          <p>
            {t('nextOld')}{' '}
            <a href={`${dashboard}#${oldLessons ? 'week' : 'tests'}`} target="_blank">
              {t('alertDetails')}
            </a>
          </p>
        </div>
      )}
    </>
  );
}
