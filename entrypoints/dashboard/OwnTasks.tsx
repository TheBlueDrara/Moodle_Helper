/** The student's own tasks in the tasks tab (docs/OWN-TASKS.md): their rows and their one form. */
import { Icon } from '../../components/Icon';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { OwnMark } from '../../components/Page';
import { dayWords, israelDate } from '../../lib/israelTime';
import { dueSoon } from '../../lib/moodle/items';
import { shortCourseName } from '../../lib/courseName';
import { changeOwn, cleanTitle, dateValue, dueAt, ownDay, TITLE_MAX } from '../../lib/ownTasks';
import type { OwnTask } from '../../lib/ownTasks';
import { t } from '../../lib/page';
import type { Block, Course, Task, Tasks } from '../../lib/tabs';
import { Cap, Row } from './parts';

/** In days, never in hours: an own task has no hour. */
export function ownLeft(at: number, now: number) {
  const day = <bdi>{dayWords(at, now, t('locale')).day}</bdi>;
  return dueSoon(at, now) ? (
    <span class="pill warn">
      <Icon name="clock" />
      {day}
    </span>
  ) : (
    day
  );
}

interface Fields {
  title: string;
  course: string;
  date: string;
}

interface Form extends Fields {
  /** Missing: a new one. As it was when the form opened. */
  task?: OwnTask;
  was: Fields;
  errors: Partial<Record<keyof Fields, string>>;
  failed?: boolean;
  /** Whether to delete. */
  asking?: boolean;
}

const FIELDS = ['title', 'course', 'date'] as const;

interface Props {
  baseUrl: string;
  now: number;
  courses?: Course[];
  /** All the cards, for the short name of a course that is gone. */
  blocks: Block<Tasks>[];
  /** The rows on screen. */
  onScreen: Task[];
  /** Whether a task of this moment passes the date filter. */
  inDates: (at: number) => boolean;
  /** A task is about to be marked as done: it keeps its place. */
  onDone: (id: number) => void;
  /** Another open panel has the primary button. */
  plain?: boolean;
}

export function useOwnTasks({
  baseUrl,
  now,
  courses,
  blocks,
  onScreen,
  inDates,
  onDone,
  plain,
}: Props) {
  const [form, setForm] = useState<Form>();
  const [status, setStatus] = useState<{ text: string; seen?: boolean }>();
  const [tickFailed, setTickFailed] = useState<number>();
  const busy = useRef(false);
  // The box holds the press until a newer list arrives, or any rerender would undo it.
  const [pressed, setPressed] = useState<{ task: OwnTask; done: boolean }>();
  /** Gives the element once it is on screen with the new data. */
  const focusNext = useRef<() => HTMLElement | null>(undefined);

  useLayoutEffect(() => {
    const element = focusNext.current?.();
    if (!element) return;
    focusNext.current = undefined;
    const details = element.closest('details');
    if (details) details.open = true;
    element.focus();
  });
  const focus = (selector: string) => {
    focusNext.current = () => document.querySelector<HTMLElement>(`#panel-tasks ${selector}`);
  };

  const changed = !!form && FIELDS.some((field) => form[field] !== form.was[field]);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [changed]);

  function open(task?: OwnTask) {
    setStatus(undefined);
    // One form at a time: what was typed stays.
    if (form) {
      const field = document.querySelector<HTMLElement>('#panel-tasks .own-form input');
      const details = field?.closest('details');
      if (details) details.open = true;
      return field?.focus();
    }
    const fields = {
      title: task?.title ?? '',
      course: task ? String(task.course.id) : '',
      date: task ? dateValue(task.at) : '',
    };
    setForm({ ...fields, was: fields, task, errors: {} });
    focus('.own-form input');
  }

  function close(to: string) {
    setForm(undefined);
    focus(`[data-at="${to}"]`);
  }
  const cancel = () => close(form!.task ? `edit-${form!.task.id}` : 'add');

  const today = dateValue(now);
  const last = `${Number(today.slice(0, 4)) + 1}-12-31`;

  async function save() {
    if (!form || busy.current) return;
    const { task, date, was } = form;
    const title = cleanTitle(form.title);
    // A date that was not touched may have passed.
    const kept = task && date === was.date;
    const course =
      task && form.course === was.course
        ? task.course
        : courses?.find((c) => String(c.id) === form.course);
    const errors: Form['errors'] = {};
    if (!title) errors.title = t('ownNoTitle');
    if (!course) errors.course = t('ownNoCourse');
    if (!kept) {
      if (!date || dueAt(date) === undefined) errors.date = t('ownNoDate');
      else if (date < today) errors.date = t('ownPastDate');
      else if (date > last) errors.date = `${t('ownFarDate')} ${last.slice(0, 4)}.`;
    }
    const wrong = FIELDS.find((field) => errors[field]);
    if (wrong) {
      setForm({ ...form, errors, failed: false });
      return focus(`.own-form [name="${wrong}"]`);
    }
    const id = task?.id ?? Date.now();
    const at = kept ? task.at : dueAt(date)!;
    const { id: courseId, name, fullName } = course as Course;
    busy.current = true;
    try {
      await changeOwn(baseUrl, id, (old) => {
        // Deleted in another tab meanwhile: saving brings it back, or the text would be lost.
        const base = old ?? task;
        return {
          ...base,
          id,
          title,
          course: { id: courseId, name: fullName ?? name },
          at,
          dated: base && base.at === at ? base.dated : Date.now(),
        };
      });
    } catch {
      setForm((open) => open && { ...open, errors: {}, failed: true });
      return;
    } finally {
      busy.current = false;
    }
    setForm(undefined);
    if (!inDates(at)) {
      setStatus({ text: t('ownOutside'), seen: true });
      return focus('[data-at="add"]');
    }
    setStatus({ text: t(task ? 'ownChanged' : 'ownSaved') });
    const sig = JSON.stringify([title, at, courseId]);
    focusNext.current = () => {
      const button = document.querySelector<HTMLElement>(`#panel-tasks [data-at="edit-${id}"]`);
      return button?.dataset.sig === sig ? button : null;
    };
  }

  async function remove() {
    const id = form!.task!.id;
    if (busy.current) return;
    busy.current = true;
    try {
      await changeOwn(baseUrl, id, () => undefined);
    } catch {
      setForm((open) => open && { ...open, asking: false, failed: true });
      return;
    } finally {
      busy.current = false;
    }
    setStatus({ text: t('ownDeleted') });
    close('add');
  }

  async function tick(done: boolean, task: OwnTask) {
    setPressed({ task, done });
    setTickFailed(undefined);
    setStatus(undefined);
    if (done) onDone(task.id);
    focusNext.current = () =>
      document.querySelector<HTMLElement>(
        `#panel-tasks [data-at="box-${task.id}"][data-done="${done}"]`,
      );
    try {
      await changeOwn(
        baseUrl,
        task.id,
        (old) => old && { ...old, done: done ? Date.now() : undefined },
      );
    } catch {
      focusNext.current = undefined;
      setPressed(undefined);
      return setTickFailed(task.id);
    }
    setStatus({ text: `${t(done ? 'ownTicked' : 'ownUnticked')} ${task.title}` });
  }

  const field = (name: keyof Fields) => ({
    name,
    value: form![name],
    'aria-invalid': !!form!.errors[name],
    'aria-describedby': form!.errors[name] ? `own-${name}-error` : undefined,
  });
  // Its error goes too: it was about the old value.
  const set = (name: keyof Fields, value: string) =>
    setForm(
      (open) => open && { ...open, [name]: value, errors: { ...open.errors, [name]: undefined } },
    );
  const error = (name: keyof Fields) =>
    form!.errors[name] && (
      <span class="field-error" id={`own-${name}-error`}>
        {form!.errors[name]}
      </span>
    );

  /** Called, not rendered: a new component on every render would lose the focus. */
  function formBox() {
    const { task, date, asking, failed } = form!;
    const due = dueAt(date);
    const options = courses ?? [];
    // Gone from Moodle's list: the task's own course is still offered.
    const gone = task && !options.some((c) => c.id === task.course.id) && task.course;
    const goneName =
      gone &&
      (blocks.find((b) => b.course?.id === gone.id)?.name ?? shortCourseName(gone.name, []));
    return (
      <form
        class="panelbox own-form"
        aria-label={t(task ? 'ownEdit' : 'ownAdd')}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          if (asking) setForm({ ...form!, asking: false });
          else if (!changed) cancel();
        }}
      >
        <div class="fields">
          <div>
            <label>
              {t('ownWhat')}
              <input
                {...field('title')}
                maxLength={TITLE_MAX}
                dir="auto"
                onInput={(e) => set('title', e.currentTarget.value)}
              />
            </label>
            {error('title')}
          </div>
          <div>
            <label>
              {t('type_course')}
              <select {...field('course')} onChange={(e) => set('course', e.currentTarget.value)}>
                <option value="">{t('ownPickCourse')}</option>
                {options.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
                {gone && <option value={String(gone.id)}>{goneName}</option>}
              </select>
            </label>
            {error('course')}
          </div>
          <div>
            <label>
              {t('ownDate')}
              <input
                {...field('date')}
                type="date"
                min={today}
                max={last}
                onInput={(e) => set('date', e.currentTarget.value)}
              />
            </label>
            {/* The browser shows the field in its own language. */}
            {due !== undefined && (
              <span class="muted words">{israelDate(due, t('locale'), { dateStyle: 'full' })}</span>
            )}
            {error('date')}
          </div>
        </div>
        {failed && <p role="alert">{t('saveFailed')}</p>}
        {asking ? (
          <>
            <p id="own-ask">{t('ownAsk')}</p>
            <div class="ask-acts">
              <button type="button" class="danger" onClick={(e) => e.detail > 1 || void remove()}>
                {t('ownDelete')}
              </button>
              <button
                type="button"
                data-at="keep"
                aria-describedby="own-ask"
                onClick={() => setForm({ ...form!, asking: false })}
              >
                {t('cancel')}
              </button>
            </div>
          </>
        ) : (
          <div class="ask-acts">
            <button
              type="submit"
              class="primary"
              onClick={(e) => e.detail > 1 && e.preventDefault()}
            >
              {t('noteSave')}
            </button>
            <button type="button" onClick={cancel}>
              {t('cancel')}
            </button>
            {task && (
              <button
                type="button"
                class="danger"
                onClick={(e) => {
                  if (e.detail > 1) return;
                  setForm({ ...form!, asking: true });
                  focus('.own-form [data-at="keep"]');
                }}
              >
                {t('ownDelete')}
              </button>
            )}
          </div>
        )}
        {!task && <p class="muted">{t('ownAbout')}</p>}
      </form>
    );
  }

  const editing = form?.task?.id;
  const inRow = editing !== undefined && onScreen.some((task) => task.own?.id === editing);

  return {
    button: !!courses?.length && (
      <button
        type="button"
        class={form || plain ? 'own-add' : 'own-add primary'}
        data-at="add"
        onClick={() => open()}
      >
        {t('ownAdd')}
      </button>
    ),
    /** The form of a new task, or of one whose row is no longer on screen. */
    top: form && !inRow && formBox(),
    status: (
      <p role="status" class={status?.seen ? 'own-outside' : 'sr'}>
        {status?.text}
      </p>
    ),
    row(task: Task) {
      const own = task.own!;
      const done = own.done !== undefined;
      return (
        <Row
          key={task.key}
          title={
            <div class={done ? 'starred own-done' : 'starred'}>
              <input
                type="checkbox"
                data-at={`box-${own.id}`}
                data-done={String(done)}
                checked={pressed?.task === own ? pressed.done : done}
                title={t('ownDoneBox')}
                aria-label={`${t('ownDoneBox')}: ${own.title}`}
                onChange={(e) => void tick(e.currentTarget.checked, own)}
              />
              <div>
                <span class="title">
                  <bdi>{task.title}</bdi>
                </span>{' '}
                <OwnMark />
                {task.twin && (
                  <span class="sub">
                    {t('ownTwin')} <bdi>{task.twin}</bdi>. {t('ownTwinEnd')}
                  </span>
                )}
              </div>
            </div>
          }
          middle={
            <>
              <Cap k="ownDate" />
              <bdi>{ownDay(own.at, now)}</bdi>
            </>
          }
          end={
            <span class="own-end">
              {done ? (
                t('ownIsDone')
              ) : own.at < now ? (
                <span class="pill bad">
                  <Icon name="circle-alert" />
                  {t('lineOverdue')}
                </span>
              ) : (
                ownLeft(own.at, now)
              )}
              <button
                type="button"
                class="quiet"
                data-at={`edit-${own.id}`}
                data-sig={JSON.stringify([own.title, own.at, own.course.id])}
                aria-label={`${t('ownEditButton')}: ${own.title}`}
                onClick={() => open(own)}
              >
                {t('ownEditButton')}
              </button>
            </span>
          }
          under={
            (editing === own.id || tickFailed === own.id) && (
              <>
                {tickFailed === own.id && <p role="alert">{t('saveFailed')}</p>}
                {editing === own.id && formBox()}
              </>
            )
          }
        />
      );
    },
  };
}
