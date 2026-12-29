/** מערכת שעות: the coming lessons by day, the exam calendar, or a semester's week. */
import { CourseMark } from '../../components/CourseMark';
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { ChangeLink } from '../../components/Page';
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import {
  dateEnds,
  filterByDate,
  savedState,
  testsView,
  type Block,
  type Course,
  type Slot,
  type Tests,
  type Tab,
  type Week as Content,
} from '../../lib/tabs';
import type { MoodleTest } from '../../lib/moodle/moodleTests';
import { joinUrl } from '../../lib/zoomLink';
import {
  examSoon,
  type Exam,
  type Lesson,
  type Saved,
  type SemesterLesson,
} from '../../lib/yedion/schedule';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import { ExamCalendar, examsAhead, toldAhead, type Shown as ExamShown } from './ExamCalendar';
import {
  Box,
  clock,
  colorClass,
  ConnectBox,
  CourseLink,
  dayAndTime,
  datedExam,
  ReadAt,
  Notice,
  shortDay,
  YedionLink,
  type Look,
} from './parts';
import { colours, openSemester, Semester, type SemesterName } from './Semester';
import { usePress } from './usePress';

/** Where a lesson is: its room, and its Zoom link when it has one. */
function Place({ slot }: { slot: Slot }) {
  const zoom = slot.page ? t('zoomPage') : 'Zoom';
  return (
    <span class="muted">
      {slot.room && (
        // A bare number says nothing on a card.
        <bdi>{/^\d+$/.test(slot.room) ? `${t('roomNumber')} ${slot.room}` : slot.room}</bdi>
      )}
      {slot.zoom && (
        <>
          {slot.room && ' · '}
          {slot.url ? (
            <a
              href={joinUrl(slot.url)}
              target="_blank"
              rel="noreferrer"
              // A course may have two of these, so the day and hour are said.
              aria-label={`${zoom}: ${slot.title}, ${dayAndTime(slot.start)}`}
            >
              {zoom}
            </a>
          ) : (
            zoom
          )}
        </>
      )}
    </span>
  );
}

interface Shown {
  slot: Slot;
  course?: Course;
  name: string;
}

const byTime = (a: Shown, b: Shown) => a.slot.start - b.slot.start || a.slot.end - b.slot.end;

/** `date`: its heading does not say the day. */
function Card(props: { look: Look; it: Shown; colour: string; date?: boolean }) {
  const { look, it, colour, date } = props;
  const { slot, course, name } = it;
  return (
    <li class={`item ${colour}`}>
      {date && (
        <span class="muted">
          <bdi>{shortDay(slot.start)}</bdi>
        </span>
      )}
      <b>
        <bdi dir="ltr">
          {clock(slot.start)}
          {slot.end > slot.start && `–${clock(slot.end)}`}
        </bdi>
        {slot.isNew && <span class="new">{t('newMark')}</span>}
      </b>
      <CourseMark colour={colour} />
      {course ? <CourseLink look={look} course={course} /> : <bdi>{name}</bdi>}
      <Place slot={slot} />
      {slot.running && (
        <div class="change-line">
          <span class="pill now-on">{t('meetingNow')}</span>
        </div>
      )}
      {slot.change && (
        <div class="change-line">
          <ChangeLink change={slot.change} />
        </div>
      )}
    </li>
  );
}

interface Props {
  look: Look;
  tab: Tab<Content> & { days: number[] };
  now: number;
  access?: boolean;
  lessons?: Saved<Lesson>;
  exams?: Saved<Exam>;
  /** The tests tab's blocks: the exams ahead. */
  tests: Block<Tests>[];
  /** The tests ahead that only Moodle announces. */
  told: MoodleTest[];
  /** The view on screen is the exam calendar. */
  examsView: boolean;
  /** The view on screen is a semester's week. */
  semesterView: boolean;
  semesters?: Saved<SemesterLesson>;
  courses?: Course[];
}

export function Week(props: Props) {
  const { look, tab, now, access, lessons, exams, tests, told, examsView } = props;
  const { semesterView, semesters } = props;
  // Here, so that a load goes on while another view is on screen.
  const press = usePress();
  // Never saved.
  const [chosen, setChosen] = useState<SemesterName>();
  const semester = chosen ?? openSemester(semesters?.items ?? []);
  const all = tab.blocks.flatMap((b) => [...b.lessons, ...b.later]);
  const today = israelDay(now);
  const wasNew = useHeld(all);
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);
  const result = filterByDate(all, range, now, 'ahead', (slot) => ({
    at: slot.start,
    isNew: wasNew(slot),
    why: [!!slot.change && 'whyLessons'],
  }));
  const { filtering } = result;
  // Its own choice, apart from the lessons'.
  const [examRange, setExamRange] = useState(ALL_DATES);
  const ahead = examsAhead(testsView(tests, 'exams'));
  const examResult = filterByDate<ExamShown>(
    [...ahead, ...toldAhead(told)],
    examRange,
    now,
    'ahead',
    (it) =>
      'told' in it
        ? { at: it.exam.start, why: [examSoon(it.exam.start, now) && 'whyExams'] }
        : datedExam(it.exam, now),
  );
  let { blocks, days } = tab;
  let cut = false;
  if (filtering) {
    const inRange = new Set(result.shown);
    // The first seven days with a lesson are the columns.
    const inDays = [...new Set(result.shown.map((s) => s.day))].sort((a, b) => a - b);
    days = inDays.slice(0, 7);
    cut = inDays.length > days.length;
    blocks = tab.blocks
      .map((b) => {
        const shown = [...b.lessons, ...b.later]
          .filter((s) => inRange.has(s))
          .sort((x, y) => x.start - y.start);
        const lessons = shown.filter((s) => days.includes(s.day));
        return { ...b, lessons, later: shown.filter((s) => !days.includes(s.day)) };
      })
      .filter((b) => b.lessons.length || b.later.length);
  }
  const past =
    range.choice === 'dates' &&
    dateEnds(range).some((at) => at !== undefined && israelDay(at) < today);
  const slots = blocks
    .flatMap(({ course, name, lessons }) => lessons.map((slot) => ({ slot, course, name })))
    .sort(byTime);
  // After the days: the next one of a course that has none in them, and what has a warning.
  const after = blocks
    .flatMap(({ course, name, lessons, later }) =>
      later
        .filter((s, i) => (!i && !lessons.length) || s.change || s.isNew)
        .map((slot) => ({ slot, course, name })),
    )
    .sort(byTime);
  const unmatched = [...new Set([...slots, ...after].filter((s) => !s.course).map((s) => s.name))];
  // The semester's courses first, so they get the colour that view gives them.
  const colour = colours(
    [...(semesters?.items ?? []), ...[...slots, ...after].map((s) => ({ course: s.name }))],
    look,
    props.courses ?? [],
  );
  const card = (it: Shown, date?: boolean) => (
    <Card
      key={it.slot.key}
      look={look}
      it={it}
      colour={it.course ? colorClass(look, it.course) : colour(it.name)}
      date={date}
    />
  );
  const state = savedState(
    lessons,
    (lessons?.items ?? []).filter((l) => l.end > now),
    7,
    now,
  );
  // No timetable to show, so whatever is on screen is Moodle's meetings.
  const zoomOnly =
    access === false ||
    (access && !lessons) ||
    !!state?.past ||
    (!!lessons?.unreadable && !lessons.items.length);
  const read = !!lessons && (!!lessons.items.length || !lessons.unreadable);
  const chip = (href: string, current: boolean, label: string) => (
    <a class="chip" href={href} aria-current={current ? 'true' : undefined}>
      {t(label)}
    </a>
  );
  const bar = (
    <div class="viewbar">
      <nav class="bar" aria-label={t('weekViews')}>
        {chip('#week', !examsView && !semesterView, 'weekLessons')}
        {chip('#week/exams', examsView, 'weekExams')}
        {chip('#week/semester', semesterView, 'weekSemester')}
      </nav>
      {semesterView
        ? access &&
          !!semesters?.items.length && (
            <div class="bar" role="group" aria-label={t('semPick')}>
              {(['א', 'ב'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  class="chip"
                  aria-current={semester === id ? 'true' : undefined}
                  onClick={() => setChosen(id)}
                >
                  {t(id === 'א' ? 'semA' : 'semB')}
                </button>
              ))}
            </div>
          )
        : examsView
          ? ahead.length + told.length > 0 && (
              <DateLine
                key="exams"
                label="examsDate"
                direction="ahead"
                range={examRange}
                onChange={setExamRange}
                result={examResult}
              />
            )
          : all.length > 0 && (
              <DateLine
                key="lessons"
                label="weekDate"
                direction="ahead"
                all="weekAll"
                noMonth
                range={range}
                onChange={setRange}
                result={result}
              />
            )}
    </div>
  );
  if (semesterView) {
    return (
      <>
        {bar}
        <Semester
          look={look}
          now={now}
          access={access}
          courses={props.courses ?? []}
          saved={semesters}
          semester={semester}
          press={press}
        />
      </>
    );
  }
  if (examsView) {
    return (
      <>
        {bar}
        <DateStatus filtering={examResult.filtering} count={examResult.shown.length} />
        <ExamCalendar
          look={look}
          now={now}
          access={access}
          exams={exams}
          ahead={ahead.length}
          told={told.length}
          shown={examResult.shown}
          filtering={examResult.filtering}
          press={press}
        />
      </>
    );
  }
  return (
    <>
      {bar}
      {access === false && <ConnectBox hint="weekConnectHint" />}
      {access && !lessons && (
        <div class="box">
          <p>{t('weekMissing')}</p>
          <p>
            <YedionLink button />
          </p>
        </div>
      )}
      {lessons?.unreadable && (
        <Notice text="nextUnreadable">
          <YedionLink />
        </Notice>
      )}
      {state?.past && (
        <Notice text="nextLessonsPast">
          <YedionLink />
        </Notice>
      )}
      {state?.old && !lessons!.unreadable && (
        <Notice text="nextOld">
          <YedionLink />
        </Notice>
      )}
      <DateStatus filtering={filtering} count={result.shown.length} />
      {past && <p class="muted range">{t('weekPast')}</p>}
      {cut && <p class="muted range">{t('weekFirstDays')}</p>}
      {all.length > 0 && !result.shown.length && <Box text="datesEmpty" />}
      {zoomOnly && blocks.length > 0 && <h3 class="zoom-only">{t('weekZoomOnly')}</h3>}
      {slots.length + after.length > 0 && (
        <div class="sem">
          {days.map((day) => {
            const own = slots.filter((s) => s.slot.day === day);
            return (
              own.length > 0 && (
                <section key={day}>
                  <h3>
                    <bdi>{shortDay(own[0]!.slot.start)}</bdi>
                    {day === today && <strong class="cal-today">{t('group_today')}</strong>}
                    {day === today + 1 && (
                      <span class="muted">
                        {' '}
                        {dayWords(own[0]!.slot.start, now, t('locale')).day}
                      </span>
                    )}
                  </h3>
                  <ul>{own.map((it) => card(it))}</ul>
                </section>
              )
            );
          })}
          {after.length > 0 && (
            <section key="later">
              <h3>{t('group_later')}</h3>
              <ul>{after.map((it) => card(it, true))}</ul>
            </section>
          )}
        </div>
      )}
      {!tab.blocks.length && lessons && !lessons.unreadable && !lessons.items.length && (
        <Box text="nextNoLessons" />
      )}
      {(tab.blocks.length > 0 || read) && (
        <div class="foot">
          {/* Also with no mark on screen: that must never read as "nothing changed". */}
          {tab.blocks.length > 0 && <p class="muted">{t('lessonChangeHint')}</p>}
          {unmatched.length > 0 && (
            <p class="muted">
              {t('lessonsNoMoodle')}{' '}
              {unmatched.map((name, i) => (
                <Fragment key={name}>
                  {i > 0 && ', '}
                  <bdi>{name}</bdi>
                </Fragment>
              ))}
              . {t('lessonsNoMoodleHint')}
            </p>
          )}
          {read && (
            <ReadAt at={lessons.readAt}>
              <YedionLink />
            </ReadAt>
          )}
        </div>
      )}
    </>
  );
}
