/** מערכת שעות > מבחנים: every exam on its day. The details stay in מבחנים וציונים. */
import { CourseMark } from '../../components/CourseMark';
import { Icon } from '../../components/Icon';
import { examCalendar, lateSitting } from '../../lib/examCalendar';
import { dayWords, israelDay } from '../../lib/israelTime';
import type { MoodleTest } from '../../lib/moodle/moodleTests';
import { t } from '../../lib/page';
import type { Block, Course, Tests } from '../../lib/tabs';
import { examMark, examSoon, type Exam, type Saved } from '../../lib/yedion/schedule';
import { ToldSource } from '../../components/ToldSource';
import { loadList } from './getFile';
import {
  Box,
  clock,
  colorClass,
  ConnectBox,
  EXAM_LINES,
  ExamNotices,
  examState,
  mediumDay,
  ReadAt,
  shortDay,
  type Look,
} from './parts';
import type { usePress } from './usePress';

export interface Ahead {
  exam: Exam;
  course?: Course;
  name: string;
  /** The course has more than one exam type ahead, so the type is said. */
  typed: boolean;
}

export const examsAhead = (blocks: Block<Tests>[]): Ahead[] =>
  blocks.flatMap(({ exams, course, name }) => {
    const typed = new Set(exams.map((e) => e.exam.type)).size > 1;
    return exams.map(({ exam }) => ({ exam, course, name, typed }));
  });

/** A test that only Moodle announces, in the calendar's shape. */
export const toldAhead = (tests: MoodleTest[]) =>
  tests.map((told) => ({ exam: { start: told.start, timed: told.timed }, told }));
export type Shown = Ahead | ReturnType<typeof toldAhead>[number];

function ToldTile(props: { look: Look; told: MoodleTest; now: number; today: boolean }) {
  const { look, told, now, today } = props;
  const { course, name, start, timed, url } = told;
  const hour = timed ? `${t('toldBy')} ${clock(start)}` : t('toldNoHour');
  const { day } = dayWords(start, now, t('locale'));
  const soon = !today && examSoon(start, now);
  // As on the exams' tiles: what is seen first, in its order.
  const spoken = [
    course.name,
    name,
    hour,
    t(told.source === 'post' ? 'toldPost' : 'toldTask'),
    soon && day,
    shortDay(start),
    !soon && day,
    t('opensNewTab'),
  ];
  return (
    <a
      class={`exam told ${colorClass(look, course)}`}
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={spoken.filter(Boolean).join(', ')}
      title={course.name}
    >
      <b>
        <span>
          <CourseMark colour={colorClass(look, course)} />
          <bdi>{course.name}</bdi>
        </span>
      </b>
      <span class="when">
        <bdi>{name}</bdi>
        <span class="dot">{'\u00a0· '}</span>
        <bdi>{hour}</bdi>
      </span>
      <span class="when">
        <ToldSource test={told} />
      </span>
      {soon && (
        <span class="pill warn">
          <Icon name="clock" />
          <bdi>{day}</bdi>
        </span>
      )}
    </a>
  );
}

/** `today`: its day already says so. */
function Tile(props: { look: Look; it: Ahead; now: number; today: boolean }) {
  const { look, it, now, today } = props;
  const { exam, course, typed } = it;
  const name = course?.name ?? it.name;
  const sitting = exam.sitting && `${t('nextSitting')} ${exam.sitting}`;
  const hour = exam.timed ? clock(exam.start) : t('examCalNoHour');
  const { day } = dayWords(exam.start, now, t('locale'));
  const mark = examMark(exam, now);
  const soon = !mark && !today && examSoon(exam.start, now);
  // What is seen comes first and in the same order, so that the name holds the visible text.
  const spoken = [
    name,
    sitting,
    hour,
    typed && exam.type,
    mark ? t(mark) : soon && day,
    !typed && exam.type,
    shortDay(exam.start),
    !soon && day,
  ];
  const late = lateSitting(exam.sitting) ? ' late' : '';
  return (
    <a
      class={`exam ${colorClass(look, course)}${late}`}
      href={course ? `#tests/exams/${course.id}` : '#tests/exams'}
      aria-label={spoken.filter(Boolean).join(', ')}
      title={name}
    >
      <b>
        <span>
          <CourseMark colour={colorClass(look, course)} />
          <bdi>{name}</bdi>
        </span>
      </b>
      <span class="when">
        {sitting && (
          <>
            <bdi>{sitting}</bdi>
            <span class="dot">{'\u00a0· '}</span>
          </>
        )}
        <bdi>{hour}</bdi>
      </span>
      {typed && (
        <span class="when">
          <bdi>{exam.type}</bdi>
        </span>
      )}
      {mark ? (
        <span class="pill warn">{t(mark)}</span>
      ) : (
        soon && (
          <span class="pill warn">
            <Icon name="clock" />
            <bdi>{day}</bdi>
          </span>
        )
      )}
    </a>
  );
}

export function ExamCalendar(props: {
  look: Look;
  now: number;
  access?: boolean;
  exams?: Saved<Exam>;
  /** How many exams of מידע-נט are ahead, filtered or not. */
  ahead: number;
  /** The same for the tests that only Moodle announces. */
  told: number;
  shown: Shown[];
  filtering: boolean;
  press: ReturnType<typeof usePress>;
}) {
  const { look, now, access, exams, ahead, told, shown, filtering, press } = props;
  const cells = examCalendar(shown, now, filtering);
  const today = israelDay(now);
  // Only a list that was read, with exams still ahead, can say which days are free.
  const known = exams && !exams.unreadable && !examState(exams, now).past;
  const load = <a href="#tests/exams">{t('calLoadExams')}</a>;
  return (
    <>
      {access === false && <ConnectBox hint="examCalConnectHint" />}
      {access && !exams && (
        <div class="box">
          <p>{t(told ? 'toldOnly' : 'examsMissing')}</p>
          <p>{load}</p>
        </div>
      )}
      {access && <ExamNotices exams={exams} now={now} button={load} />}
      {access && exams && !exams.unreadable && !ahead && !examState(exams, now).past && (
        <Box text="examsEmpty" />
      )}
      {ahead + told > 0 && !shown.length && <Box text="datesEmpty" />}
      {cells.length > 0 && (
        <>
          <div class="cal-head" aria-hidden="true">
            {t('examCalDays')
              .split(' ')
              .map((day) => (
                <span key={day}>{day}</span>
              ))}
          </div>
          <ol class="cal">
            {cells.map((cell) =>
              'weeks' in cell ? (
                <li key={cell.day} class="weeks-off" aria-hidden="true">
                  <bdi>{cell.weeks}</bdi> {t(known ? 'examCalWeeksOff' : 'examCalWeeksUnknown')}
                </li>
              ) : (
                <li
                  key={cell.day}
                  class={cell.exams.length ? undefined : cell.day < today ? 'empty over' : 'empty'}
                  aria-hidden={cell.exams.length ? undefined : 'true'}
                >
                  {known && cell.free > 0 && (
                    <span class="free sr">
                      {cell.free < 3
                        ? t(cell.free === 1 ? 'examCalDayOff' : 'examCalTwoDaysOff')
                        : `${cell.free} ${t('examCalDaysOff')}`}
                    </span>
                  )}
                  <span class={cell.month ? 'date first' : 'date'}>
                    <bdi class="short">
                      {cell.month ? mediumDay(cell.at) : new Date(cell.at).getUTCDate()}
                    </bdi>
                    <bdi class="long">{shortDay(cell.at)}</bdi>
                  </span>
                  {cell.today && <strong class="cal-today">{t('group_today')}</strong>}
                  {cell.exams.map((it) =>
                    'told' in it ? (
                      <ToldTile
                        key={`${it.told.url} ${it.told.name}`}
                        look={look}
                        told={it.told}
                        now={now}
                        today={cell.today}
                      />
                    ) : (
                      <Tile
                        key={`${it.exam.start} ${it.name} ${it.exam.type} ${it.exam.sitting}`}
                        look={look}
                        it={it}
                        now={now}
                        today={cell.today}
                      />
                    ),
                  )}
                </li>
              ),
            )}
          </ol>
        </>
      )}
      {access && exams && (
        <div class="foot">
          <ReadAt at={exams.readAt}>
            {press.button(
              'exams-foot',
              (report, signal) => loadList('exams', report, signal),
              'examsUpdate',
              'quiet',
            )}
          </ReadAt>
          {press.line('exams-foot', EXAM_LINES)}
        </div>
      )}
    </>
  );
}
