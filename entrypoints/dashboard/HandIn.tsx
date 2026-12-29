/** Handing in one file from a homework row (docs/SUBMIT.md): the button, the panel, the marks. */
import { Icon } from '../../components/Icon';
import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { dayWords } from '../../lib/israelTime';
import {
  checkFile,
  handIn,
  readForm,
  readResult,
  type FileProblem,
  type HandForm,
  type Outcome,
  type Step,
  type Why,
} from '../../lib/moodle/handIn';
import {
  keptAnswers,
  missingAnswers,
  isShown,
  type Answers,
  type Piece,
  type Question,
} from '../../lib/moodle/handInQuestions';
import { MoodleError } from '../../lib/moodle/moodleClient';
import { t } from '../../lib/page';
import type { Block, Task, Tasks } from '../../lib/tabs';
import { clock, Notice } from './parts';

type List = 'late' | 'open';
type Mark = 'done' | 'draft' | 'unknown';

interface Panel {
  task: Task;
  cmid: number;
  course: string;
  form?: HandForm;
  file?: File;
  /** To Moodle's questions. Only in this panel: never saved. */
  answers: Answers;
  /** The message of each missing answer, after a press. */
  errors?: Record<string, string>;
  /** Moodle's questions were not the ones answered. */
  changed?: boolean;
  /** `pressed`: found only after the press on the sending button. */
  problem?: { kind: FileProblem; file: File; pressed?: boolean };
  /** It became late between choosing and pressing. */
  lateNow?: boolean;
  cancelled?: boolean;
  reading?: boolean;
  /** Sending. */
  step?: Step;
  progress?: [number, number];
  out?: Outcome;
  /** The outcome came after a press on the sending button. */
  pressed?: boolean;
}

/** A row that stays where it was, whatever a refresh or the date filter says. */
interface Held {
  block: Block<Tasks>;
  list: List;
  index: number;
  task: Task;
}

const WHY: Record<Why, string> = {
  textOnly: 'handTextOnly',
  textFile: 'handTextFile',
  timeLimit: 'handTimeLimit',
  group: 'handGroup',
  handedIn: 'handAlready',
  draftExists: 'handDraftExists',
  noWay: 'handNoWay',
  declaration: 'handDeclaration',
  unknown: 'handUnknownForm',
};

/** One decimal. The file's is rounded up: never "100 MB, up to 100 MB" as an error. */
const mb = (bytes: number) => Math.ceil((bytes * 10) / 1_048_576) / 10;
const upTo = (bytes: number) => Math.floor((bytes * 10) / 1_048_576) / 10;

function problemText({ kind, file, pressed }: NonNullable<Panel['problem']>) {
  const keys = { unreadable: 'handUnreadable', empty: 'handEmpty', noEnding: 'handNoEnding' };
  const ending = file.name.slice(file.name.lastIndexOf('.') + 1).toUpperCase();
  // Isolated, or the Latin parts are drawn in the wrong order in Hebrew.
  const text =
    kind === 'big'
      ? `${t('handBig')} \u2068${mb(file.size)} MB\u2069.`
      : kind === 'type'
        ? `${t('handType')} \u2068${ending}\u2069.`
        : t(keys[kind]);
  return pressed ? `${text} ${t('handNothingSent')}` : text;
}

/** What an outcome says, on screen and to a screen reader. Before the save: nothing was sent. */
function resultText(out: Outcome, pressed?: boolean, file?: File) {
  const nothing = pressed ? ` ${t('handNothingSent')}` : '';
  switch (out.kind) {
    case 'done':
      return `${t('handDone')} \u2068${out.name}\u2069`;
    case 'draft':
      return t('handDraft');
    case 'unknown':
      return t(out.declared ? 'handDeclSaveUnknown' : 'handUnknown');
    case 'declRefused':
      return t('handDeclRefused');
    case 'declUnknown':
      return t('handDeclUnknown');
    case 'refused':
      return t('handRefused');
    case 'cut':
      return t('handCut');
    case 'load':
      return `${t('handLoad')}${nothing}`;
    case 'busy':
      return t('handBusy');
    case 'late':
      return t('handLate');
    case 'questions':
      return t('handQuestionsChanged');
    case 'cancelled':
      return t('handCancelled');
    case 'login':
      return t(file ? 'handLoginFile' : 'handLogin');
    case 'case':
      // After a press: it was handed in from elsewhere, or closed meanwhile.
      if (pressed && out.why === 'handedIn') return t('handAlreadyKept');
      return `${t(pressed && out.why === 'noWay' ? 'handClosed' : WHY[out.why])}${nothing}`;
    default:
      return '';
  }
}

/** Moodle's words, with only their links kept. */
const linked = (text: Piece[]) =>
  text.map((piece, i) =>
    piece.href ? (
      <a key={i} href={piece.href} target="_blank" rel="noreferrer">
        {piece.text}
      </a>
    ) : (
      piece.text
    ),
  );

/** One of Moodle's questions, with Moodle's own words. `at`: what the focus is sent to. */
function Asked(props: {
  q: Question;
  at: string;
  value?: string;
  error?: string;
  set: (value: string) => void;
}) {
  const { q, at, value, error, set } = props;
  const id = `hand-${at}`;
  const described = [
    q.before && `${id}-before`,
    q.help && `${id}-help`,
    q.named && `${id}-named`,
    error && `${id}-error`,
  ];
  const field = {
    'aria-invalid': !!error,
    'aria-describedby': described.filter(Boolean).join(' ') || undefined,
  };
  const optional = !q.required && <span class="muted"> {t('handOptional')}</span>;
  const before = q.before && (
    <div class="before" id={`${id}-before`}>
      {q.before.map((text, i) => (
        <p key={i} dir="auto">
          {linked(text)}
        </p>
      ))}
    </div>
  );
  const under = (
    <>
      {q.help && (
        <p class="muted" id={`${id}-help`} dir="auto">
          {q.help}
        </p>
      )}
      {q.named && (
        <p class="muted" id={`${id}-named`}>
          {t('handNamed')}
        </p>
      )}
      {error && (
        <p class="field-error" id={`${id}-error`}>
          {t(error)}
        </p>
      )}
    </>
  );
  if (q.kind === 'radio') {
    return (
      <fieldset>
        <legend dir="auto">{q.label}</legend>
        <div class="opts">
          {q.options!.map((option, i) => (
            <label key={option.value}>
              <input
                type="radio"
                name={id}
                data-at={i ? undefined : at}
                checked={value === option.value}
                onChange={() => set(option.value)}
                {...field}
              />
              <span dir="auto">{option.label}</span>
            </label>
          ))}
        </div>
        {under}
      </fieldset>
    );
  }
  if (q.kind === 'many') {
    const picked = value?.split(',') ?? [];
    return (
      <fieldset>
        <legend dir="auto">
          {q.label}
          {optional}
        </legend>
        <div class="opts grid">
          {q.options!.map((option, i) => (
            <label key={option.value}>
              <input
                type="checkbox"
                data-at={i ? undefined : at}
                checked={picked.includes(option.value)}
                onChange={(e) => {
                  const { checked } = e.currentTarget;
                  const now = q.options!.filter((o) =>
                    o === option ? checked : picked.includes(o.value),
                  );
                  set(now.map((o) => o.value).join(','));
                }}
                {...field}
              />
              <span dir="auto">{option.label}</span>
            </label>
          ))}
        </div>
        {under}
      </fieldset>
    );
  }
  if (q.kind === 'tick') {
    return (
      <div>
        {before}
        {q.label && (
          <p dir="auto">
            <strong>{q.label}</strong>
          </p>
        )}
        <label class="tick">
          <input
            type="checkbox"
            data-at={at}
            checked={!!value}
            onChange={(e) => set(e.currentTarget.checked ? q.on! : '')}
            {...field}
          />
          <span dir="auto">
            {linked(q.text!)}
            {optional}
          </span>
        </label>
        {under}
      </div>
    );
  }
  const typed = {
    id,
    'aria-required': q.required,
    'data-at': at,
    value: value ?? '',
    maxLength: q.maxlength,
    dir: 'auto' as const,
    onInput: (e: Event) => set((e.currentTarget as HTMLInputElement).value),
    ...field,
  };
  return (
    <div>
      {before}
      <label for={id}>
        <span dir="auto">{q.label}</span>
        {optional}
      </label>
      {q.kind === 'select' ? (
        <select
          id={id}
          data-at={at}
          value={value ?? ''}
          onChange={(e) => set(e.currentTarget.value)}
          {...field}
        >
          <option value="">{t('handChoose')}</option>
          {q.options!.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : q.kind === 'long' ? (
        <textarea rows={q.when ? 2 : 4} {...typed} />
      ) : (
        <input type="text" {...typed} />
      )}
      {under}
    </div>
  );
}

/** Whether the student answered anything; the filled-in name does not count. */
const answered = ({ form, answers }: Panel) =>
  !!form?.questions.some((q) => (answers[q.name] ?? '') !== (q.initial ?? ''));

interface Props {
  baseUrl: string;
  /** This tab is the one on screen. */
  shown: boolean;
  onHandedIn: () => void;
}

export function useHandIn({ baseUrl, shown, onHandedIn }: Props) {
  const [panel, setPanel] = useState<Panel>();
  const [status, setStatus] = useState('');
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [held, setHeld] = useState<Held[]>([]);
  /** `sent`: the save was posted, and nothing may be called cancelled any more. */
  const run = useRef({ controller: new AbortController(), busy: false, sent: false });
  const focusNext = useRef<() => HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const element = focusNext.current?.();
    if (!element) return;
    focusNext.current = undefined;
    const details = element.closest('details.course-card, .course-card details');
    if (details) (details as HTMLDetailsElement).open = true;
    element.focus();
  });
  const find = (selector: string) =>
    document.querySelector<HTMLElement>(`#panel-tasks ${selector}`);
  const focus = (at: string) => {
    focusNext.current = () => find(`[data-at="${at}"]`);
  };

  useEffect(
    () => () => {
      if (!run.current.sent) run.current.controller.abort();
    },
    [],
  );

  useEffect(() => {
    if (shown) return;
    setHeld((all) => all.filter((h) => marks[h.task.key] !== 'done'));
    if (panel?.out?.kind === 'done') setPanel(undefined);
  }, [shown, marks, panel]);

  const sending = !!panel?.step;
  useEffect(() => {
    if (!sending) return;
    const warn = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [sending]);

  const update = (change: Partial<Panel>) => setPanel((old) => old && { ...old, ...change });

  function begin() {
    const next = { controller: new AbortController(), busy: true, sent: false };
    run.current = next;
    return next;
  }

  /** The first reading: only for the limits and to say what can't be done from here. */
  async function read(target: Panel) {
    const mine = begin();
    setPanel({ ...target, reading: true, out: undefined });
    setStatus(t('handReading'));
    let form: HandForm | undefined;
    let out: Outcome | undefined;
    try {
      const got = await readForm(baseUrl, target.cmid, target.task.title, mine.controller.signal);
      if (typeof got === 'string') out = { kind: 'case', why: got };
      else form = got;
    } catch (error) {
      if (!mine.controller.signal.aborted && !(error instanceof MoodleError)) console.warn(error);
      out = {
        kind: error instanceof MoodleError && error.code === 'NOT_LOGGED_IN' ? 'login' : 'load',
      };
    }
    if (run.current !== mine || mine.controller.signal.aborted) return;
    mine.busy = false;
    // The list is older than what Moodle just said.
    if (out?.kind === 'case' && out.why === 'handedIn') onHandedIn();
    const answers = form
      ? keptAnswers(target.form?.questions ?? [], target.answers, form.questions)
      : target.answers;
    setPanel({ ...target, reading: false, form, out, answers });
    setStatus(out ? resultText(out) : '');
    const from = `hand-${target.cmid}`;
    focusNext.current = () => {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && active.dataset.at !== from) return active;
      return find(`[data-at="${out ? 'hand-result' : 'hand-title'}"]`);
    };
  }

  function open(target: Panel, where: Omit<Held, 'task'>) {
    const final = ['done', 'draft', 'unknown', 'case'].includes(panel?.out?.kind ?? '');
    const kept = !!panel && (!!panel.file || answered(panel));
    if (panel && panel.cmid === target.cmid && !kept) return close();
    if (panel && (panel.step || (kept && !final))) {
      const title = find('[data-at="hand-title"]');
      const details = title?.closest('details');
      if (details) details.open = true;
      return title?.focus();
    }
    run.current.controller.abort();
    const { task } = target;
    setHeld((all) => [
      ...all.filter(
        (h) => h.task.key !== task.key && (h.task.key !== panel?.task.key || marks[h.task.key]),
      ),
      { ...where, task },
    ]);
    void read(target);
  }

  function close() {
    const { cmid, task } = panel!;
    run.current.controller.abort();
    setPanel(undefined);
    setStatus('');
    if (marks[task.key] !== 'done') setHeld((all) => all.filter((h) => h.task.key !== task.key));
    focusNext.current = () =>
      find(`[data-at="hand-${cmid}"]`) ?? find(`a[href="${CSS.escape(task.url)}"]`);
  }

  async function choose(file: File) {
    const { form } = panel!;
    const kind = await checkFile(file, form!.limits);
    const problem = kind && { kind, file };
    update({ file: kind ? undefined : file, problem, cancelled: false });
    setStatus(problem ? problemText(problem) : `${t('handChosen')} ${file.name}`);
  }

  function finish(out: Outcome, pressed: boolean) {
    const { task } = panel!;
    if (out.kind === 'done' || out.kind === 'draft' || out.kind === 'unknown') {
      const mark = out.kind;
      setMarks((all) => ({ ...all, [task.key]: mark }));
      if (mark === 'done') onHandedIn();
    }
    if (out.kind === 'case' && out.why === 'handedIn') onHandedIn();
    const back = { step: undefined, progress: undefined, pressed };
    if (out.kind === 'cancelled') {
      update({ ...back, cancelled: true });
      setStatus(resultText(out));
      return focus('hand-file');
    }
    if (out.kind === 'late') {
      update({ ...back, lateNow: true });
      setStatus(resultText(out));
      return focus('hand-late');
    }
    if (out.kind === 'questions') {
      const answers = keptAnswers(panel!.form!.questions, panel!.answers, out.form.questions);
      update({ ...back, form: out.form, answers, changed: true });
      setStatus(resultText(out));
      return focus('hand-changed');
    }
    if (out.kind === 'file') {
      const problem = { kind: out.problem, file: panel!.file!, pressed };
      update({ ...back, form: out.form, file: undefined, problem });
      setStatus(problemText(problem));
      return focus('hand-file');
    }
    update({ ...back, out });
    setStatus(resultText(out, pressed, panel!.file));
    focus('hand-result');
  }

  /** `toldLate`: the late notice was on screen at the press. */
  async function send(toldLate: boolean) {
    if (run.current.busy) return;
    const { cmid, task, form, file, answers } = panel!;
    const errors = missingAnswers(form!.questions, answers);
    const first = form!.questions.findIndex((q) => q.name in errors);
    if (first >= 0) {
      update({ errors, cancelled: false });
      return focus(`q${first}`);
    }
    const mine = begin();
    update({ step: 'check', cancelled: false, lateNow: false, changed: false, errors });
    setStatus(t('handChecking'));
    focus('hand-progress');
    let saving = false;
    const out = await handIn({
      baseUrl,
      cmid,
      title: task.title,
      userId: form!.userId,
      file: file!,
      questions: form!.questions,
      answers,
      signal: mine.controller.signal,
      newlyLate: () => !toldLate && task.due !== undefined && task.due < Date.now(),
      onStep(step) {
        if (step === 'declare' || step === 'save') mine.sent = true;
        if (step === 'save') saving = true;
        update({ step });
        setStatus(
          t(
            {
              check: 'handChecking',
              upload: 'handUploadStart',
              declare: 'handDeclaring',
              save: 'handSaving',
              result: 'handJudging',
            }[step],
          ),
        );
      },
      onProgress: (loaded, total) => update({ progress: [loaded, total] }),
    }).catch((error): Outcome => {
      console.warn('Hand in failed', error instanceof Error ? error.name : '');
      if (!mine.sent) return { kind: 'load' };
      if (!saving) return { kind: 'declUnknown' };
      const declared = form!.declaration && ({ declared: true } as const);
      return { kind: 'unknown', name: file!.name, ...declared };
    });
    if (run.current !== mine) return;
    mine.busy = false;
    finish(out, true);
  }

  async function recheck(name: string) {
    if (run.current.busy) return;
    const mine = begin();
    mine.sent = true;
    const before = panel!.out as { declared?: true };
    update({ step: 'result' });
    setStatus(t('handJudging'));
    focus('hand-progress');
    let out = await readResult(baseUrl, panel!.cmid, name);
    if (out.kind === 'unknown' && before.declared) out = { ...out, declared: true };
    if (run.current !== mine) return;
    mine.busy = false;
    finish(out, true);
  }

  /** Only back to choosing: sending always needs a new press on the sending button. */
  function retry() {
    if (!panel!.form) return void read(panel!);
    // The declaration's first question.
    const declared = ['declRefused', 'declUnknown'].includes(panel!.out!.kind);
    update({ out: undefined });
    setStatus('');
    focus(declared ? 'q0' : 'hand-file');
  }

  function setAnswer(name: string, value: string) {
    setPanel((old) => {
      if (!old) return old;
      const answers = { ...old.answers, [name]: value };
      if (!value) delete answers[name];
      const errors = { ...old.errors };
      delete errors[name];
      return { ...old, answers, errors };
    });
  }

  function questions() {
    const { form, answers, errors, changed } = panel!;
    if (!form!.questions.length && !changed) return null;
    return (
      <>
        {changed && (
          <div class="notice" data-at="hand-changed" tabIndex={-1}>
            <p>{t('handQuestionsChanged')}</p>
          </div>
        )}
        {form!.questions.map((q, i) => {
          const head = !q.part
            ? (i === 0 || form!.questions[i - 1]!.part) && 'handQuestions'
            : i === 0 && 'handDeclHead';
          return (
            isShown(q, form!.questions, answers) && (
              <Fragment key={q.name}>
                {head && <h4>{t(head)}</h4>}
                <Asked
                  q={q}
                  at={`q${i}`}
                  value={answers[q.name]}
                  error={errors?.[q.name]}
                  set={(value) => setAnswer(q.name, value)}
                />
              </Fragment>
            )
          );
        })}
      </>
    );
  }

  const taskUrl = () => `${baseUrl}/mod/assign/view.php?id=${panel!.cmid}`;
  const link = (primary?: boolean) => (
    <a
      class={primary ? 'button primary' : 'button'}
      href={taskUrl()}
      target="_blank"
      rel="noreferrer"
    >
      {t('handOpen')}
    </a>
  );
  const button = (label: string, onClick: () => void, at?: string) => (
    <button type="button" data-at={at} onClick={(e) => e.detail > 1 || onClick()}>
      {t(label)}
    </button>
  );

  function lateNotice() {
    const { task, lateNow } = panel!;
    const { due } = task;
    return (
      due !== undefined &&
      due < Date.now() && (
        <div class="notice" data-at="hand-late" tabIndex={-1}>
          <p>{t(lateNow ? 'handLate' : 'handLatePassed')}</p>
        </div>
      )
    );
  }

  function fileBox() {
    const { form, file, problem, task, course, cancelled, errors } = panel!;
    const asks = form!.questions.length > 0;
    const { declaration } = form!;
    // The declaration has its own line.
    const theirs = form!.questions.some((q) => !declaration || !q.part);
    const { max, types, many } = form!.limits;
    const late = task.due !== undefined && task.due < Date.now();
    const names = types.map((type) => type.slice(1).toUpperCase()).join(', ');
    const chosenAt = file && dayWords(file.lastModified, Date.now(), t('locale')).day;
    return (
      <>
        {lateNotice()}
        <div class="drop">
          <span class="button" aria-hidden="true">
            {t(file ? 'handReplace' : 'handPick')}
          </span>
          {file ? <bdi>{file.name}</bdi> : <span class="muted drag">{t('handDrag')}</span>}
          <input
            type="file"
            data-at="hand-file"
            accept={types.join(',') || undefined}
            aria-label={file ? `${t('handReplace')}: ${file.name}` : t('handPick')}
            aria-invalid={!!problem}
            aria-describedby={
              problem ? 'hand-error hand-limits' : file ? 'hand-info' : 'hand-limits'
            }
            onChange={(e) => {
              const chosen = e.currentTarget.files?.[0];
              // Or choosing the same file again would do nothing.
              e.currentTarget.value = '';
              if (chosen) void choose(chosen);
            }}
          />
        </div>
        {problem && (
          <p class="field-error" id="hand-error">
            {problemText(problem)}
          </p>
        )}
        {file && (
          <p class="muted" id="hand-info">
            <bdi>{mb(file.size)} MB</bdi> · {t('handSavedAt')} {chosenAt},{' '}
            <bdi>{clock(file.lastModified)}</bdi>
          </p>
        )}
        {!file && (!many || max !== undefined) && (
          <p class="muted" id="hand-limits">
            {!many && t('handOneFile')}
            {max !== undefined && (
              <>
                {!many && ', '}
                {t('handUpTo')} <bdi>{upTo(max)} MB</bdi>
              </>
            )}
            .
          </p>
        )}
        {!file &&
          types.length > 0 &&
          (types.length > 8 ? (
            <details>
              <summary>
                {t('handTypesFold')} (<bdi>{types.length}</bdi>)
              </summary>
              <p dir="ltr">{names}</p>
            </details>
          ) : (
            <p class="muted">
              {t('handTypes')} <bdi dir="ltr">{names}</bdi>
            </p>
          ))}
        {many && (
          <p class="muted">
            {t('handMany')}{' '}
            <a href={taskUrl()} target="_blank" rel="noreferrer">
              {t('handOpen')}
            </a>
          </p>
        )}
        {questions()}
        {cancelled && <p>{t('handCancelled')}</p>}
        {file && (
          <>
            <p id="hand-ask">
              <strong>
                {t('handWill')} "<bdi>{task.title}</bdi>" {t('handInCourse')} <bdi>{course}</bdi>.
              </strong>
              <br />
              {t('handChange')}
              {theirs && (
                <>
                  <br />
                  {t('handAnswersSent')}
                </>
              )}
              {declaration && (
                <>
                  <br />
                  {t('handDeclSent')}
                </>
              )}
            </p>
            <div class="ask-acts">
              <button
                type="button"
                class="primary"
                aria-describedby="hand-ask"
                onClick={(e) => e.detail > 1 || void send(late)}
              >
                {t('handSend')}
              </button>
              {button('cancel', close)}
              {asks && (
                <span role="status">{!!Object.keys(errors ?? {}).length && t('handMissing')}</span>
              )}
            </div>
          </>
        )}
        {!file && <div class="ask-acts">{button('cancel', close)}</div>}
      </>
    );
  }

  function sendingBox() {
    const { step, progress } = panel!;
    const [loaded, total] = progress ?? [0, panel!.file!.size];
    const percent = total ? Math.floor((loaded * 100) / total) : 0;
    return (
      <>
        <div data-at="hand-progress" tabIndex={-1}>
          {step === 'upload' && (
            <progress value={percent} max={100} aria-label={t('handUploadStart')} />
          )}
          <p>
            {step === 'check' && t('handChecking')}
            {step === 'upload' && (
              <>
                {t('handUploading')} <bdi>{percent}%</bdi> (<bdi>{mb(loaded)}</bdi> {t('handOf')}{' '}
                <bdi>{mb(total)} MB</bdi>).
              </>
            )}
            {step === 'declare' && t('handDeclaring')}
            {step === 'save' && t('handSaving')}
            {step === 'result' && t('handJudging')}
          </p>
        </div>
        <p class="muted">{t('handStay')}</p>
        {(step === 'check' || step === 'upload') && (
          <div class="ask-acts">
            {button('cancel', () => {
              // The save may have been posted since this was drawn.
              if (!run.current.sent) run.current.controller.abort();
            })}
          </div>
        )}
      </>
    );
  }

  function endBox() {
    const { out, file, pressed } = panel!;
    const result = (children: preact.ComponentChildren) => (
      <div data-at="hand-result" tabIndex={-1}>
        {children}
      </div>
    );
    const text = resultText(out!, pressed, file);
    const amber = () => result(<Notice>{text}</Notice>);
    const acts = (...children: preact.ComponentChildren[]) => (
      <div class="ask-acts">{children}</div>
    );
    switch (out!.kind) {
      case 'done':
        return (
          <>
            {result(
              <p>
                <strong>
                  <Icon name="check" />
                  {t('handDone')} <bdi>{(out as { name: string }).name}</bdi>
                </strong>
              </p>,
            )}
            {acts(link(), button('close', close))}
          </>
        );
      case 'draft':
        return (
          <>
            {amber()}
            {acts(link(true), button('close', close))}
          </>
        );
      case 'unknown': {
        const { name } = out as { name: string };
        return (
          <>
            {amber()}
            {acts(
              link(),
              button('handRecheck', () => void recheck(name)),
              button('close', close),
            )}
          </>
        );
      }
      case 'case':
        return (
          <>
            {amber()}
            {acts(link(true), button('close', close))}
          </>
        );
      case 'login':
        return (
          <>
            {result(<p>{text}</p>)}
            {acts(
              <a class="button" href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
                {t('openMoodle')}
              </a>,
              button('handContinue', retry),
              button('cancel', close),
            )}
          </>
        );
      case 'declUnknown':
        return (
          <>
            {amber()}
            {acts(link(true), button('handDeclBack', retry), button('cancel', close))}
          </>
        );
      case 'declRefused':
      case 'refused': {
        const { text: answer } = out as { text?: string };
        return (
          <>
            {result(
              <>
                <Notice>{text}</Notice>
                {answer && (
                  <p>
                    {t('handAnswer')} <bdi>{answer}</bdi>
                  </p>
                )}
              </>,
            )}
            {acts(
              button(out!.kind === 'refused' ? 'handRetry' : 'handDeclBack', retry),
              link(),
              button('cancel', close),
            )}
          </>
        );
      }
      case 'busy':
        return (
          <>
            {amber()}
            {acts(button('handRetry', retry), link(), button('cancel', close))}
          </>
        );
      default:
        return (
          <>
            {result(<p>{text}</p>)}
            {acts(button('handRetry', retry), button(file ? 'cancel' : 'close', close))}
          </>
        );
    }
  }

  /** Called, not rendered: a new component on every render would lose the focus. */
  function box() {
    const { reading, step, out, file } = panel!;
    const title =
      step === 'declare' || step === 'save' || step === 'result' || out
        ? 'handTitle'
        : reading
          ? ''
          : 'handTitleNot';
    return (
      <div
        class="panelbox hand-in"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !file && !step && !answered(panel!)) close();
        }}
      >
        {title && (
          <h3 class="ask-title" data-at="hand-title" tabIndex={-1}>
            {t(title)}
          </h3>
        )}
        {reading ? (
          <>
            <p>{t('handReading')}</p>
            <div class="ask-acts">{button('cancel', close)}</div>
          </>
        ) : step ? (
          sendingBox()
        ) : out ? (
          endBox()
        ) : (
          fileBox()
        )}
      </div>
    );
  }

  return {
    /** The task whose panel is open. */
    openKey: panel?.task.key,
    holding: held.length > 0,
    done: (task: Task) => marks[task.key] === 'done',
    /** The cards, with the held rows where they were. */
    hold(blocks: Block<Tasks>[]) {
      let all = blocks;
      for (const { block, list, index, task } of held) {
        if (all.find((b) => b.key === block.key)?.[list].some((x) => x.key === task.key)) continue;
        if (!all.some((b) => b.key === block.key)) {
          const empty = { late: [], open: [], closed: [], submitted: [], other: [], ownDone: [] };
          all = [...all, { ...block, ...empty }];
        }
        const strip = (tasks: Task[]) => tasks.filter((x) => x.key !== task.key);
        all = all.map((b) => {
          const next = {
            ...b,
            late: strip(b.late),
            open: strip(b.open),
            closed: strip(b.closed),
            submitted: strip(b.submitted),
            other: strip(b.other),
          };
          if (b.key === block.key) next[list].splice(index, 0, task);
          return next;
        });
      }
      return all;
    },
    status: (
      <p role="status" class="sr hand-status">
        {status}
      </p>
    ),
    /** What a waiting homework row gets: its third column and what opens under it. */
    row(task: Task, block: Block<Tasks>, end: preact.ComponentChildren) {
      const found = /\/mod\/assign\/view\.php\?id=(\d+)$/.exec(task.url);
      const list: List = block.late.includes(task) ? 'late' : 'open';
      const index = block[list].indexOf(task);
      if (
        task.module !== 'assign' ||
        task.own ||
        index < 0 ||
        !found ||
        !task.url.startsWith(`${baseUrl}/`)
      ) {
        return { end };
      }
      const cmid = Number(found[1]);
      const mark = marks[task.key];
      const course = block.course?.name ?? block.name;
      const mine = panel?.task.key === task.key ? panel : undefined;
      const under = !!mine && box();
      // The page's clock stands still while the panel is open, and its texts already say "late".
      if (mine && list === 'open' && task.due !== undefined && task.due < Date.now()) {
        end = (
          <span class="pill bad">
            <Icon name="circle-alert" />
            {t('lineOverdue')}
          </span>
        );
      }
      // Beside a chosen file it would read as a second way to hand in.
      const hidden = !!mine && !!(mine.file || mine.step);
      if (mark === 'done')
        return {
          end: (
            <span class="pill ok">
              <Icon name="check" />
              {t('handMarkDone')}
            </span>
          ),
          under,
        };
      if (mark) {
        return {
          end: (
            <span class="own-end">
              {end}
              <span class="pill warn">
                {t(mark === 'draft' ? 'handMarkDraft' : 'handMarkUnknown')}
              </span>
            </span>
          ),
          under,
        };
      }
      return {
        end: (
          <span class="own-end">
            {end}
            {!hidden && (
              <button
                type="button"
                data-at={`hand-${cmid}`}
                aria-label={`${t('handButton')}: ${task.title}`}
                aria-expanded={!!under}
                onClick={(e) =>
                  e.detail > 1 || open({ task, cmid, course, answers: {} }, { block, list, index })
                }
              >
                {t('handButton')}
              </button>
            )}
          </span>
        ),
        under,
      };
    },
  };
}
