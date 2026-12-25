/** מערכת שעות: the week of lessons (a column per day), the exam calendar, or a semester's week. */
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
import type { Exam, Lesson, Saved, SemesterLesson } from '../../lib/yedion/schedule';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import { ExamCalendar, examsAhead } from './ExamCalendar';
import {
  Box,
  clock,
  ColHead,
  ConnectBox,
  datedExam,
  fullDate,
  Group,
  Notice,
  shortDay,
  YedionLink,
  type Look,
} from './parts';
import { openSemester, Semester, type SemesterName } from './Semester';
import { usePress } from './usePress';

/** Where a lesson is: its room, and its Zoom link when it has one. */
function Place({ slot }: { slot: Slot }) {
  const zoom = slot.page ? t('zoomPage') : 'Zoom';
  return (
    <span class="muted">
      {slot.room && <bdi>{slot.room}</bdi>}
      {slot.zoom && (
        <>
          {slot.room && ' · '}
          {slot.url ? (
            <a
              href={slot.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`${zoom}: ${slot.title}`}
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

function Time({ slot }: { slot: Slot }) {
  return (
    <div class="lesson">
      <b>
        <bdi dir="ltr">
          {clock(slot.start)}
          {slot.end > slot.start && `–${clock(slot.end)}`}
        </bdi>
        {slot.isNew && <span class="new">{t('newMark')}</span>}
      </b>
      <Place slot={slot} />
      {slot.running && <span class="pill now-on">{t('meetingNow')}</span>}
      {slot.change && (
        <div class="change-line">
          <ChangeLink change={slot.change} />
        </div>
      )}
    </div>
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
  /** The view on screen is the exam calendar. */
  examsView: boolean;
  /** The view on screen is a semester's week. */
  semesterView: boolean;
  semesters?: Saved<SemesterLesson>;
  courses?: Course[];
}

export function Week(props: Props) {
  const { look, tab, now, access, lessons, exams, tests, examsView } = props;
  const { semesterView, semesters } = props;
  // Here, so that a load goes on while another view is on screen.
  const press = usePress();
  // Never saved.
  const [chosen, setChosen] = useState<SemesterName>();
  const semester = chosen ?? openSemester(semesters?.items ?? []);
  const all = tab.blocks.flatMap((b) => [...b.lessons, ...b.later]);
  const startOn = (day: number) => all.find((s) => s.day === day)!.start;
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
  const examResult = filterByDate(ahead, examRange, now, 'ahead', (it) => datedExam(it.exam, now));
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
  const columns = { '--n': String(days.length) };
  const column = days.indexOf(today) + 1;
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
  const chip = (href: string, current: boolean, label: string, n = 0) => (
    <a class="chip" href={href} aria-current={current ? 'true' : undefined}>
      {t(label)}
      {n > 0 && <bdi>{n}</bdi>}
    </a>
  );
  const bar = (
    <div class="viewbar">
      <nav class="bar" aria-label={t('weekViews')}>
        {chip('#week', !examsView && !semesterView, 'weekLessons')}
        {chip('#week/exams', examsView, 'calExams', examResult.shown.length)}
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
          ? ahead.length > 0 && (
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
          shown={examResult.shown}
          filtering={examResult.filtering}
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
      {days.length > 0 && (
        <ColHead>
          <div class="days" style={columns}>
            {days.map((day) => (
              <span key={day} class={day === today ? 'today' : undefined}>
                <bdi>{shortDay(startOn(day))}</bdi>
              </span>
            ))}
          </div>
        </ColHead>
      )}
      {blocks.map((block) => {
        const first = block.lessons[0] ?? block.later[0]!;
        const own = [...new Set(block.lessons.map((s) => s.day))];
        // After the columns: the next one of a course that has none in them, and what has a warning.
        const after = block.later.filter(
          (s, i) => (!i && !block.lessons.length) || s.change || s.isNew,
        );
        return (
          <Group
            key={block.key}
            look={look}
            course={block.course}
            name={block.name}
            aside={<p class="muted">{dayWords(first.start, now, t('locale')).day}</p>}
          >
            <ul
              class={column ? 'days has-today' : 'days'}
              style={{ ...columns, '--today': String(column) }}
            >
              {own.map((day) => (
                <li
                  class={day === today ? 'slot num today' : 'slot num'}
                  key={day}
                  style={{ '--d': String(days.indexOf(day) + 1) }}
                >
                  <span class="day">
                    <bdi>{shortDay(startOn(day))}</bdi>
                  </span>
                  {block.lessons
                    .filter((s) => s.day === day)
                    .map((slot) => (
                      <Time key={slot.key} slot={slot} />
                    ))}
                </li>
              ))}
            </ul>
            {after.length > 0 && (
              <ul>
                {after.map((slot) => (
                  <li class="later num" key={slot.key}>
                    <bdi>{shortDay(slot.start)}</bdi> <Time slot={slot} />
                  </li>
                ))}
              </ul>
            )}
          </Group>
        );
      })}
      {!tab.blocks.length && lessons && !lessons.unreadable && !lessons.items.length && (
        <Box text="nextNoLessons" />
      )}
      {(tab.blocks.length > 0 || read) && (
        <div class="foot">
          {/* Also with no mark on screen: that must never read as "nothing changed". */}
          {tab.blocks.length > 0 && <p class="muted">{t('lessonChangeHint')}</p>}
          {read && (
            <p class="muted">
              {t('testsReadAt')} <bdi>{fullDate(lessons.readAt)}</bdi>
            </p>
          )}
        </div>
      )}
    </>
  );
}
