/** The pieces that more than one tab uses. */
import { CourseMark } from '../../components/CourseMark';
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { colorClass as slotClass } from '../../lib/courseColor';
import { dayAndTime as israelDayAndTime, dayWords, israelDate } from '../../lib/israelTime';
import { courseUrl } from '../../lib/moodle/search';
import { t } from '../../lib/page';
import type { Lines } from './usePress';
import { savedState, type Course, type Dated } from '../../lib/tabs';
import { examChange, examSoon, type Exam, type Saved } from '../../lib/yedion/schedule';
import { requestYedion } from '../../lib/useYedion';
import { YEDION_LOGIN } from '../../lib/yedion/yedion';

/** What every course block needs. */
export interface Look {
  baseUrl: string;
  /** Colour slot by course ID. */
  colors: Record<number, number>;
}

export const clock = (at: number) =>
  israelDate(at, t('locale'), { hour: '2-digit', minute: '2-digit' });
export const shortDay = (at: number) =>
  israelDate(at, t('locale'), { weekday: 'short', day: 'numeric', month: 'short' });
export const dayAndTime = (at: number) => israelDayAndTime(at, t('locale'));
/** "24 Dec" */
export const mediumDay = (at: number) =>
  israelDate(at, t('locale'), { day: 'numeric', month: 'short' });
export const mediumDate = (at: number) => israelDate(at, t('locale'), { dateStyle: 'medium' });
export const fullDate = (at: number) =>
  israelDate(at, t('locale'), { dateStyle: 'medium', timeStyle: 'short' });

/** The course's colour. A course that has none yet stays neutral: never a guess. */
export const colorClass = (look: Look, course?: Course) =>
  course ? slotClass(look.colors, course.id) : 'none';

export function CourseLink({ look, course }: { look: Look; course: Course }) {
  if (!course.id) return <bdi>{course.name}</bdi>;
  return (
    <a
      title={course.fullName}
      href={courseUrl(look.baseUrl, course.id)}
      target="_blank"
      rel="noreferrer"
    >
      <bdi>{course.name}</bdi>
    </a>
  );
}

/** One course: its name at the side, its items beside it. */
export function Group(props: {
  look: Look;
  course?: Course;
  name: string;
  children: ComponentChildren;
}) {
  const { look, course, name, children } = props;
  return (
    <section class={`group ${colorClass(look, course)}`}>
      <div class="name">
        <h2>
          <CourseMark colour={colorClass(look, course)} />
          {course ? <CourseLink look={look} course={course} /> : <bdi>{name}</bdi>}
        </h2>
        {!course && <p class="muted">{t('courseUnknown')}</p>}
      </div>
      <div class="body">{children}</div>
    </section>
  );
}

/** The column titles of a tab. Only for the eye: a narrow window and a screen reader get `Cap`. */
export function ColHead({ titles }: { titles: string[] }) {
  return (
    <div class="colhead" aria-hidden="true">
      <span>{t('type_course')}</span>
      <div class="cols">
        {titles.map((key, i) => (
          <span key={i}>{key && t(key)}</span>
        ))}
      </div>
    </div>
  );
}

/** What a cell is, where its column has no title over it. */
export const Cap = ({ k }: { k: string }) => <span class="sr cap">{t(k)}: </span>;

const NewMark = () => <span class="new">{t('newMark')}</span>;

export const NewCount = ({ n }: { n: number }) =>
  n > 0 && (
    <span class="new">
      {n} {t(n > 1 ? 'newCount' : 'newMark')}
    </span>
  );

/** A click on a summary: what was pressed stays at the same height on the screen. */
function keepInPlace(event: MouseEvent) {
  event.preventDefault();
  const summary = event.currentTarget as HTMLElement;
  const details = summary.parentElement as HTMLDetailsElement;
  const top = summary.getBoundingClientRect().top;
  details.open = !details.open;
  scrollBy(0, summary.getBoundingClientRect().top - top);
}

/** The summary of every fold that may be open over a long list. Enter and Space click it too. */
export const Summary = (props: { at?: string; children: ComponentChildren }) => (
  <summary data-at={props.at} onClick={keepInPlace}>
    {props.children}
  </summary>
);

/** A heading with its count, inside a card: there are no folds there. */
export function Part(props: {
  label: string;
  count: number;
  fresh?: number;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <div class={props.class ? `part ${props.class}` : 'part'}>
      <h3>
        {props.label} (<bdi>{props.count}</bdi>)
        <NewCount n={props.fresh ?? 0} />
      </h3>
      <ul>{props.children}</ul>
    </div>
  );
}

/**
 * One course as a card: closed it already answers, a press shows the items. In `lines`, `shut` is
 * for the closed card only and `ajar` for the open one.
 */
export function CourseCard(props: {
  look: Look;
  course?: Course;
  name: string;
  /** The block's key. */
  id: string;
  /** The tab's open cards: kept while other topics or views leave a card out. */
  opened: Set<string>;
  lines?: ComponentChildren;
  /** Without them the card does not open. */
  children?: ComponentChildren;
  /** Outside the summary, always in sight. */
  after?: ComponentChildren;
  class?: string;
  /** Not in Moodle's course list any more: no colour and no link there. */
  gone?: boolean;
}) {
  const { look, course, name, id, opened, lines, children, after, gone } = props;
  const color = gone ? 'none' : colorClass(look, course);
  const head = (
    <>
      <h2 title={course?.fullName}>
        <CourseMark colour={color} />
        <bdi>{course?.name ?? name}</bdi>
      </h2>
      {!course && <span class="muted">{t('courseUnknown')}</span>}
      {lines}
    </>
  );
  const classes = ['item course-card', color, !children && 'flat', props.class];
  return (
    <div class={classes.filter(Boolean).join(' ')} data-course={course?.id}>
      {children ? (
        <details
          open={opened.has(id)}
          onToggle={(e) => (e.currentTarget.open ? opened.add(id) : opened.delete(id))}
        >
          <Summary at={`fold-${id}`}>{head}</Summary>
          <div class="inside">
            {!!course?.id && !gone && (
              <p class="line">
                <a href={courseUrl(look.baseUrl, course.id)} target="_blank" rel="noreferrer">
                  {t('filesOpenCourse')}
                </a>
              </p>
            )}
            {children}
          </div>
        </details>
      ) : (
        <div class="head">{head}</div>
      )}
      {after}
    </div>
  );
}

/** The courses that were checked and have nothing here: after the others, nothing to open. */
export const CalmCards = (props: { look: Look; courses: Course[]; text: string }) => (
  <>
    {props.courses.map((course) => (
      <CourseCard
        key={course.id}
        look={props.look}
        course={course}
        name={course.name}
        id={String(course.id)}
        opened={new Set()}
        class="calm"
        lines={<span class="card-line muted">{t(props.text)}</span>}
      />
    ))}
  </>
);

/**
 * The order of the cards stays as first seen while the tab is open. `redo`: what the user chose;
 * when it changes, they may be sorted again.
 */
export function useKeptOrder<T extends { key: string }>(
  list: T[],
  open: boolean,
  ready: boolean,
  redo = '',
): T[] {
  const kept = useRef({ redo, keys: [] as string[] });
  if (!open || kept.current.redo !== redo) kept.current = { redo, keys: [] };
  if (!open || !ready) return list;
  const { keys } = kept.current;
  for (const { key } of list) if (!keys.includes(key)) keys.push(key);
  return [...list].sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
}

export function Row(props: {
  title: ComponentChildren;
  middle?: ComponentChildren;
  end?: ComponentChildren;
  under?: ComponentChildren;
}) {
  return (
    <li class="row">
      <div>{props.title}</div>
      <div class="num">{props.middle}</div>
      <div class="num">{props.end}</div>
      {props.under && <div class="under">{props.under}</div>}
    </li>
  );
}

/** A row's name, its new mark and the small line under it. */
export function Title(props: {
  title: string;
  url?: string;
  isNew?: boolean;
  sub?: ComponentChildren;
  /** Not bold. */
  plain?: boolean;
}) {
  const { title, url, isNew, sub, plain } = props;
  return (
    <>
      <span class={plain ? 'title plain' : 'title'}>
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" dir="auto">
            <bdi>{title}</bdi>
          </a>
        ) : (
          <bdi>{title}</bdi>
        )}
      </span>
      {isNew && <NewMark />}
      {sub && <span class="sub">{sub}</span>}
    </>
  );
}

export function YedionLink({ button }: { button?: boolean }) {
  return (
    <a
      class={button ? 'button primary' : undefined}
      href={YEDION_LOGIN}
      target="_blank"
      rel="noreferrer"
    >
      {t('testsOpenYedion')}
    </a>
  );
}

export const EXAM_LINES: Lines = {
  working: 'examsWorking',
  login: 'examsLogin',
  done: 'examsDone',
  failed: 'examsFailed',
};

/** The foot of what came from מידע-נט: when it was read, with its update button beside. */
export function ReadAt(props: { at: number; label?: string; children?: ComponentChildren }) {
  const { at, label = 'testsReadAt', children } = props;
  return (
    <div class="read-at">
      <p class="muted">
        {t(label)} <bdi>{fullDate(at)}</bdi>. {t('notAuto')}
      </p>
      {children}
    </div>
  );
}

export function ConnectBox({ hint }: { hint: string }) {
  return (
    <div class="box">
      <p>{t(hint)}</p>
      <button type="button" class="primary" onClick={requestYedion}>
        {t('testsConnect')}
      </button>
    </div>
  );
}

/** A tab's own message. */
export const Box = ({ text }: { text: string }) => (
  <div class="box">
    <p>{t(text)}</p>
  </div>
);

export function Notice({ text, children }: { text?: string; children?: ComponentChildren }) {
  return (
    <div class="notice">
      <p>
        {text && t(text)} {children}
      </p>
    </div>
  );
}

/** "Tomorrow · Thu, 24 Dec", and the time when there is one. */
export function When(props: { at: number; time?: string }) {
  const { at, time } = props;
  const { day, date } = dayWords(at, Date.now(), t('locale'));
  return (
    <>
      <strong>{day}</strong>
      {' · '}
      <bdi>{date}</bdi>
      {time && (
        <>
          {', '}
          <bdi dir="ltr">{time}</bdi>
        </>
      )}
    </>
  );
}

/** What the date filter has to know about an exam. */
export function datedExam(exam: Exam, now: number): Dated {
  const changed = Object.values(examChange(exam, now)).some(Boolean);
  return {
    at: exam.start,
    why: [examSoon(exam.start, now) && 'whyExams', changed && 'whyChanged'],
  };
}

/** What the notices say is wrong with the saved exams. */
export function examState(exams: Saved<Exam> | undefined, now: number) {
  const ahead = (exams?.items ?? []).filter((e) => e.start > now - 86_400_000);
  const state = savedState(exams, ahead, 30, now);
  return { past: state?.past, old: state?.old && !exams!.unreadable };
}

/** `button`: the first notice has it. */
export function ExamNotices(props: {
  exams?: Saved<Exam>;
  now: number;
  button: ComponentChildren;
}) {
  const { exams, now, button } = props;
  const { past, old } = examState(exams, now);
  return (
    <>
      {exams?.unreadable && <Notice text="nextUnreadable">{button}</Notice>}
      {past && <Notice text="nextExamsPast">{!exams!.unreadable && button}</Notice>}
      {old && <Notice text="nextOld">{button}</Notice>}
    </>
  );
}
