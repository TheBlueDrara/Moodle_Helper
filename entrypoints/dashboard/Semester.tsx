/** The week of a whole semester, from the timetable list of מידע-נט: days and hours, no dates. */
import { CourseMark } from '../../components/CourseMark';
import { Icon } from '../../components/Icon';
import { assignSlots } from '../../lib/courseColor';
import { findCourse } from '../../lib/courseName';
import { israelDay } from '../../lib/israelTime';
import { normalize } from '../../lib/moodle/items';
import { t } from '../../lib/page';
import type { Course } from '../../lib/tabs';
import { knownRoom, noRoomsYet, type Saved, type SemesterLesson } from '../../lib/yedion/schedule';
import { loadList } from './getFile';
import { Box, ConnectBox, ReadAt, Notice, type Look } from './parts';
import type { usePress } from './usePress';

export type SemesterName = 'א' | 'ב';

/** ב once it is published, else א. */
export const openSemester = (items: SemesterLesson[]): SemesterName =>
  items.some((l) => l.semester === 'ב') ? 'ב' : 'א';

const LINES = { working: 'semWorking', login: 'semLogin', done: 'semDone', failed: 'semFailed' };

const OLD_DAYS = 30;

/** "יום א׳". 1 January 2023 was a Sunday. */
const dayName = (day: number) =>
  new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(t('locale'), {
    weekday: 'short',
    timeZone: 'UTC',
  });

/**
 * A colour class per course name. A course matched in Moodle keeps its colour; the others get free
 * ones for this view only.
 */
export function colours(items: { course: string }[], look: Look, courses: Course[]) {
  const full = courses.map((c) => ({ id: c.id, name: c.fullName ?? c.name }));
  const ids = new Map<string, number>();
  const listed = new Map<number, { id: number; name: string }>();
  for (const { course } of items) {
    const key = normalize(course);
    if (ids.has(key)) continue;
    const found = findCourse(course, full, []) ?? { id: -ids.size - 1, name: course };
    ids.set(key, found.id);
    listed.set(found.id, found);
  }
  const slots = assignSlots(look.colors, [...listed.values()]);
  return (course: string) => `c${slots[ids.get(normalize(course))!]}`;
}

interface Props {
  look: Look;
  now: number;
  /** Undefined while being read. */
  access?: boolean;
  courses: Course[];
  saved?: Saved<SemesterLesson>;
  semester: SemesterName;
  press: ReturnType<typeof usePress>;
}

export function Semester({ look, now, access, courses, saved, semester, press }: Props) {
  if (access === false) return <ConnectBox hint="weekConnectHint" />;
  if (!access) return null;
  const all = saved?.items ?? [];
  const lessons = all.filter((l) => l.semester === semester);
  const colour = colours(all, look, courses);
  const timed = lessons
    .filter((l) => l.day !== undefined && l.from)
    .sort((a, b) => a.from!.localeCompare(b.from!));
  const untimed = lessons.filter((l) => l.day === undefined || !l.from);
  const days = [...new Set(timed.map((l) => l.day!))].sort((a, b) => a - b);
  const sites = new Set(lessons.map((l) => !l.online && l.site).filter(Boolean));
  const noRooms = noRoomsYet(timed.filter((l) => !l.online));
  const old = !!saved && israelDay(now) - israelDay(saved.readAt) > OLD_DAYS;
  const button = (at: string, label: string, style: 'primary' | 'quiet') =>
    press.button(at, (report, signal) => loadList('semesters', report, signal), label, style);

  const overlap = (l: SemesterLesson) =>
    l.overlap && (
      <span class="pill warn">
        <Icon name="circle-alert" />
        {t('semOverlap')}
      </span>
    );
  const place = (l: SemesterLesson) =>
    [
      l.tutorial && t('semTutorial'),
      l.online ? t('semOnline') : knownRoom(l.room) || (!noRooms && t('semNoRoom')),
      sites.size > 1 && !l.online && l.site,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      {all.length > 0 && saved!.unreadable && <Notice text="nextUnreadable" />}
      {all.length > 0 && old && !saved!.unreadable && <Notice text="nextOld" />}
      {!all.length && (
        <div class="box">
          {/* The line below says it right after a press; this is for the next visit. */}
          <p>{t(saved?.unreadable && !press.file ? 'semFailed' : 'semMissing')}</p>
          {button('semesters-main', 'semLoad', 'primary')}
        </div>
      )}
      {press.line('semesters-main', LINES)}
      {all.length > 0 && !lessons.length && (
        <Box text={semester === 'א' ? 'semEmptyA' : 'semEmptyB'} />
      )}
      {lessons.length > 0 && (
        <div class="sem">
          {days.map((day) => (
            <section key={day}>
              <h3>{dayName(day)}</h3>
              <ul>
                {timed
                  .filter((l) => l.day === day)
                  .map((l, i) => (
                    <li key={i} class={`item ${colour(l.course)}`}>
                      <b>
                        <bdi dir="ltr">
                          {l.from}–{l.to}
                        </bdi>
                      </b>
                      <CourseMark colour={colour(l.course)} />
                      <bdi>{l.course}</bdi>
                      <span class="muted">{place(l)}</span>
                      {overlap(l)}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          {untimed.length > 0 && (
            <section>
              <h3>{t('semNoHours')}</h3>
              <ul>
                {untimed.map((l, i) => (
                  <li key={i} class={`item ${colour(l.course)}`}>
                    <CourseMark colour={colour(l.course)} />
                    <bdi>{l.course}</bdi>
                    <span class="muted">
                      {[l.tutorial && t('semTutorial'), l.day !== undefined && dayName(l.day)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {overlap(l)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      <div class="foot">
        {all.length > 0 && (
          <>
            {noRooms && <p class="muted">{t('semNoRooms')}</p>}
            <p class="muted">{t('semFoot')}</p>
            <ReadAt at={saved!.readAt}>{button('semesters-foot', 'semUpdate', 'quiet')}</ReadAt>
          </>
        )}
        <div class="exams-again">{press.line('semesters-foot', LINES)}</div>
      </div>
    </>
  );
}
