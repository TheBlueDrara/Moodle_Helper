/** The pieces that more than one tab uses. */
import type { ComponentChildren } from 'preact';
import { colorClass as slotClass } from '../../lib/courseColor';
import { dayWords, israelDate } from '../../lib/israelTime';
import { courseUrl } from '../../lib/moodle/search';
import { t } from '../../lib/page';
import type { Course } from '../../lib/tabs';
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
export const dayAndTime = (at: number) => `${shortDay(at)} ${clock(at)}`;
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
  aside?: ComponentChildren;
  children: ComponentChildren;
}) {
  const { look, course, name, aside, children } = props;
  return (
    <section class={`group ${colorClass(look, course)}`}>
      <div class="name">
        <h2>{course ? <CourseLink look={look} course={course} /> : <bdi>{name}</bdi>}</h2>
        {!course && <p class="muted">{t('courseUnknown')}</p>}
        {aside}
      </div>
      <div class="body">{children}</div>
    </section>
  );
}

/** The column titles of a tab. Only for the eye: a narrow window and a screen reader get `Cap`. */
export function ColHead({ titles, children }: { titles?: string[]; children?: ComponentChildren }) {
  return (
    <div class="colhead" aria-hidden="true">
      <span>{t('type_course')}</span>
      {children ?? (
        <div class="cols">
          {titles!.map((key, i) => (
            <span key={i}>{key && t(key)}</span>
          ))}
        </div>
      )}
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

/** `fresh`: how many new ones are inside, so none hides unnoticed. */
export function Fold(props: {
  label: string;
  count: number;
  fresh?: number;
  /** A mark of something inside. */
  note?: ComponentChildren;
  /** For moving focus to its summary. */
  at?: string;
  children: ComponentChildren;
}) {
  return (
    <details>
      <Summary at={props.at}>
        {props.label} (<bdi>{props.count}</bdi>)
        <NewCount n={props.fresh ?? 0} />
        {props.note && <span class="pill warn">{props.note}</span>}
      </Summary>
      {props.children}
    </details>
  );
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

/** Course names in the line at the bottom of a tab. */
export const names = (courses: Course[]) =>
  courses.map((course, i) => (
    <span key={course.id}>
      {i > 0 && ', '}
      <bdi title={course.fullName}>{course.name}</bdi>
    </span>
  ));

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
          {' '}
          <bdi dir="ltr">{time}</bdi>
        </>
      )}
    </>
  );
}
