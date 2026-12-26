/**
 * Handing in one file to a Moodle assignment (docs/SUBMIT.md): reading its pages, sending, and
 * judging what Moodle then shows. The file, its name and the form's values are never saved or logged.
 */
import { z } from 'zod';
import { declarationData, DECLARATION_FORM, readCollege } from './declaration';
import {
  answerFields,
  cutObject,
  readQuestions,
  sameQuestions,
  words,
  type Answers,
  type Question,
} from './handInQuestions';
import { normalize, plainText } from './items';
import { call, MoodleError, request } from './moodleClient';

/** Why a task is handed in on Moodle itself. */
export type Why =
  | 'textOnly'
  | 'textFile'
  | 'timeLimit'
  | 'group'
  | 'handedIn'
  | 'draftExists'
  | 'noWay'
  | 'declaration'
  | 'unknown';

export interface Limits {
  /** Bytes. Missing: none. */
  max?: number;
  /** Endings with the dot. Empty: any. */
  types: string[];
  /** The task takes more than one file. */
  many: boolean;
}

export interface HandForm {
  userId: string;
  /** The form's hidden fields and its save button, exactly as read. */
  fields: [string, string][];
  /** What the student answers: the college's declaration and tick, then Moodle's own. */
  questions: Question[];
  /** The declaration form's hidden fields. Missing: there is none. */
  declaration?: [string, string][];
  /** What the upload is sent with. */
  upload: Record<string, string>;
  limits: Limits;
}

export type FileProblem = 'unreadable' | 'empty' | 'big' | 'noEnding' | 'type';

// Words, because nothing else tells these apart. Anything else is not opened at all.
const ADD = /^(הוספת הגשה|add submission)$/i;
const TIME_LIMIT = /time limit|זמן מוגבל|מגבלת זמן|הגבלת זמן/i;
const GROUP = /^(קבוצה|צוות|קבוצת הגשה|group|submission group|team)$/i;

/** The page, when it is the one asked for. */
function page(html: string, id: string, cmid: number, title?: string): Document | undefined {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const { body } = doc;
  if (body.id.startsWith('page-login')) throw new MoodleError('NOT_LOGGED_IN');
  const own = /(?:^|\s)cmid-(\d+)(?:\s|$)/.exec(body.className)?.[1];
  if (body.id !== id || (own !== undefined && Number(own) !== cmid)) return undefined;
  const names = () => [doc.title, ...[...doc.querySelectorAll('h1, h2')].map((h) => h.textContent)];
  if (title !== undefined && !names().some((n) => normalize(n).includes(normalize(title)))) {
    return undefined;
  }
  return doc;
}

const states = (doc: Document) =>
  [...doc.querySelectorAll('td')]
    .flatMap((td) => [...td.classList])
    .filter((c) => c.startsWith('submissionstatus'))
    .map((c) => c.slice('submissionstatus'.length));

const value = (input: Element | null | undefined) => input?.getAttribute('value') ?? '';

/** The task's page: may its form be opened? Opening it starts the clock of a timed task. */
export function judgeView(html: string, cmid: number, title: string): Why | 'form' {
  const doc = page(html, 'page-mod-assign-view', cmid, title);
  if (!doc) return 'unknown';
  const state = states(doc);
  if (state.includes('submitted')) return 'handedIn';
  if (state.includes('draft') || doc.querySelector('.fileuploadsubmission a')) return 'draftExists';
  const labels = [...doc.querySelectorAll('tr')].map(
    (tr) => tr.firstElementChild?.textContent?.trim() ?? '',
  );
  if (labels.some((label) => GROUP.test(label))) return 'group';
  if (labels.some((label) => TIME_LIMIT.test(label))) return 'timeLimit';
  if (!doc.querySelector('.submissionstatustable table, .submissionsummarytable table')) {
    return 'unknown';
  }
  if (state.some((s) => s !== 'new' && s !== 'reopened')) return 'unknown';
  const input = doc.querySelector('form input[name="action"][value="editsubmission"]');
  if (!input) return 'noWay';
  const form = input.closest('form')!;
  const button = form.querySelector('button, input[type="submit"]');
  const words = (button?.tagName === 'INPUT' ? value(button) : button?.textContent)?.trim() ?? '';
  const sure =
    form.getAttribute('method')?.toLowerCase() !== 'post' &&
    value(form.querySelector('input[name="id"]')) === String(cmid) &&
    ADD.test(words);
  return sure ? 'form' : 'unknown';
}

const id = z.union([z.number(), z.string()]);
// The college's Moodle writes some of its numbers as text.
const count = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?\d+$/)
    .transform(Number),
]);
const settingsSchema = z.object({
  itemid: id,
  maxbytes: count,
  areamaxbytes: count,
  maxfiles: count,
  list: z.array(z.unknown()),
  client_id: z.string(),
  context: z.object({ id }),
  author: z.string(),
  defaultlicense: z.string(),
  filepicker: z.object({
    accepted_types: z.union([z.string(), z.array(z.string())]).optional(),
    repositories: z.record(z.string(), z.object({ id, type: z.string() })),
  }),
});

function settings(doc: Document, itemid: string) {
  const scripts = [...doc.querySelectorAll('script')].map((s) => s.textContent).join('\n');
  for (const part of scripts.split('M.form_filemanager.init(').slice(1)) {
    let json: unknown;
    try {
      json = JSON.parse(cutObject(part) ?? '');
    } catch {
      continue;
    }
    const found = settingsSchema.safeParse(json);
    if (found.success && String(found.data.itemid) === itemid) return found.data;
  }
}

const ALLOWED =
  /^(id|action|lastmodified|userid|sesskey|_qf__mod_assign_submission_form|mform_isexpanded_id_\w+|files_filemanager|submitbutton|cancel)$/;

/**
 * The submission form. Only one with one file field, plain standard questions and, outside it, the
 * college's known declaration is filled in.
 */
export function parseForm(
  html: string,
  baseUrl: string,
  cmid: number,
  title: string,
): HandForm | Why {
  const doc = page(html, 'page-mod-assign-editsubmission', cmid, title);
  const form = doc
    ?.querySelector('form input[name="action"][value="savesubmission"]')
    ?.closest('form');
  if (!doc || !form) return 'unknown';
  const all = [...form.querySelectorAll('input, select, textarea, button')];
  const names = all.flatMap((field) => field.getAttribute('name') ?? []);
  if (names.some((n) => n.startsWith('onlinetext_editor'))) {
    return names.includes('files_filemanager') ? 'textFile' : 'textOnly';
  }
  const asked = [...new Set(names.filter((n) => !ALLOWED.test(n)))];

  const named = (name: string) => all.find((field) => field.getAttribute('name') === name);
  const itemid = value(named('files_filemanager'));
  const sesskey = value(named('sesskey'));
  const save = named('submitbutton');
  // `form.action` is the field named "action".
  const to = form.getAttribute('action');
  const address = to ? new URL(to, `${baseUrl}/mod/assign/view.php`) : undefined;
  if (
    address?.href !== `${baseUrl}/mod/assign/view.php` ||
    form.getAttribute('method')?.toLowerCase() !== 'post' ||
    value(named('id')) !== String(cmid) ||
    value(named('_qf__mod_assign_submission_form')) !== '1' ||
    !itemid ||
    !sesskey ||
    !value(save)
  ) {
    return 'unknown';
  }

  const s = settings(doc, itemid);
  if (!s) return 'unknown';
  if (s.list.length) return 'draftExists';
  const repo = Object.values(s.filepicker.repositories).find((r) => r.type === 'upload');
  if (!repo || !s.maxfiles) return 'unknown';
  const accepted = [s.filepicker.accepted_types ?? []].flat().filter(Boolean);
  const types = accepted.includes('*') ? [] : accepted;
  if (types.some((type) => !type.startsWith('.'))) return 'unknown';
  const sizes = [s.maxbytes, s.areamaxbytes].filter((n) => n > 0);

  const college = readCollege(doc, form, baseUrl, cmid, sesskey, s.author);
  // One name for two questions would share one answer.
  if (!college || college.questions.some((q) => asked.includes(q.name))) return 'declaration';
  const own = readQuestions(form, asked, s.author, baseUrl);
  if (!own) return 'unknown';

  return {
    userId: value(named('userid')),
    questions: [...college.questions, ...own],
    ...(college.fields && { declaration: college.fields }),
    fields: [
      ...all
        .filter(
          (field) =>
            field.getAttribute('type') === 'hidden' &&
            field.getAttribute('name') &&
            // An advanced checkbox's hidden field goes with its answer.
            !asked.includes(field.getAttribute('name')!),
        )
        .map((field): [string, string] => [field.getAttribute('name')!, value(field)]),
      ['submitbutton', value(save)],
    ],
    upload: {
      author: s.author,
      license: s.defaultlicense,
      itemid,
      repo_id: String(repo.id),
      p: '',
      page: '',
      env: 'filemanager',
      sesskey,
      client_id: s.client_id,
      maxbytes: String(s.maxbytes),
      areamaxbytes: String(s.areamaxbytes),
      ctx_id: String(s.context.id),
      savepath: '/',
    },
    limits: {
      max: sizes.length ? Math.min(...sizes) : undefined,
      types,
      many: s.maxfiles !== 1,
    },
  };
}

export async function checkFile(file: File, limits: Limits): Promise<FileProblem | undefined> {
  try {
    // A folder, or a file that was moved since.
    await file.slice(0, 1).arrayBuffer();
  } catch {
    return 'unreadable';
  }
  if (!file.size) return 'empty';
  if (limits.max !== undefined && file.size > limits.max) return 'big';
  const name = file.name.toLowerCase();
  if (!limits.types.length || limits.types.some((type) => name.endsWith(type.toLowerCase()))) {
    return undefined;
  }
  return name.lastIndexOf('.') > 0 ? 'type' : 'noEnding';
}

export type Judged = {
  kind: 'done' | 'draft' | 'unknown';
  name: string;
  /** Not known, and the declaration was already sent. */
  declared?: true;
};

/** What the task's page says after the save. Handed in: its state and the file, both. */
export function judgeResult(html: string, baseUrl: string, cmid: number, name: string): Judged {
  const unknown: Judged = { kind: 'unknown', name };
  let doc: Document | undefined;
  try {
    doc = page(html, 'page-mod-assign-view', cmid);
  } catch {
    return unknown;
  }
  if (!doc) return unknown;
  const hasFile = [...doc.querySelectorAll('.fileuploadsubmission a[href]')].some((link) => {
    try {
      const url = new URL(link.getAttribute('href')!, `${baseUrl}/mod/assign/view.php`);
      const [start, rest] = url.pathname.split('/assignsubmission_file/submission_files/');
      return (
        `${url.origin}${start}/`.startsWith(`${baseUrl}/pluginfile.php/`) &&
        decodeURIComponent(rest?.split('/').at(-1) ?? '') === name
      );
    } catch {
      return false;
    }
  });
  const state = states(doc);
  if (!hasFile || state.length !== 1) return unknown;
  if (state[0] === 'submitted') return { kind: 'done', name };
  return state[0] === 'draft' ? { kind: 'draft', name } : unknown;
}

const viewUrl = (baseUrl: string, cmid: number) => `${baseUrl}/mod/assign/view.php?id=${cmid}`;

/** The task's page and then its form, one request at a time. */
export async function readForm(
  baseUrl: string,
  cmid: number,
  title: string,
  signal: AbortSignal,
): Promise<HandForm | Why> {
  const get = async (url: string) => {
    signal.throwIfAborted();
    const html = await request(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    signal.throwIfAborted();
    return html;
  };
  const view = judgeView(await get(viewUrl(baseUrl, cmid)), cmid, title);
  if (view !== 'form') return view;
  const edit = await get(`${viewUrl(baseUrl, cmid)}&action=editsubmission`);
  return parseForm(edit, baseUrl, cmid, title);
}

/** Only reads. */
export async function readResult(baseUrl: string, cmid: number, name: string): Promise<Judged> {
  try {
    return judgeResult(await request(viewUrl(baseUrl, cmid)), baseUrl, cmid, name);
  } catch {
    return { kind: 'unknown', name };
  }
}

export type Step = 'check' | 'upload' | 'declare' | 'save' | 'result';

export type Outcome =
  | Judged
  | { kind: 'case'; why: Why }
  | { kind: 'file'; problem: FileProblem; form: HandForm }
  | { kind: 'questions'; form: HandForm }
  | { kind: 'refused' | 'declRefused'; text?: string }
  | { kind: 'late' | 'login' | 'load' | 'cut' | 'cancelled' | 'busy' | 'declUnknown' };

/** The name Moodle gave the file in the draft area, or why there is none. */
function upload(
  baseUrl: string,
  form: HandForm,
  file: File,
  signal: AbortSignal,
  onProgress: (loaded: number, total: number) => void,
) {
  return new Promise<string | Outcome>((resolve) => {
    if (signal.aborted) return resolve({ kind: 'cancelled' });
    const data = new FormData();
    data.append('repo_upload_file', file);
    data.append('title', file.name);
    for (const [name, text] of Object.entries(form.upload)) data.append(name, text);
    // Not fetch: it reports no progress for an upload.
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    signal.addEventListener('abort', abort);
    const end = (result: string | Outcome) => {
      signal.removeEventListener('abort', abort);
      resolve(result);
    };
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onabort = () => end({ kind: 'cancelled' });
    xhr.onerror = () => end({ kind: 'cut' });
    xhr.onload = () => {
      let answer: { file?: unknown; id?: unknown; error?: unknown; event?: unknown } = {};
      try {
        answer = (JSON.parse(xhr.responseText) as typeof answer | null) ?? {};
      } catch {
        // Not an answer of Moodle's upload: refused.
      }
      const { file: name, id, error, event } = answer;
      if (xhr.status === 200 && !error && !event && typeof name === 'string' && name && id) {
        return end(name);
      }
      end({ kind: 'refused', text: typeof error === 'string' ? plainText(error) : undefined });
    };
    xhr.open('POST', `${baseUrl}/repository/repository_ajax.php?action=upload`);
    xhr.withCredentials = true;
    xhr.send(data);
  });
}

const declared = z.discriminatedUnion('submitted', [
  z.object({ submitted: z.literal(true) }),
  z.object({ submitted: z.literal(false), html: z.string() }),
]);

/** Sends the declaration once, as Moodle's page does before the save. Undefined: Moodle took it. */
// shortcut: `request` uses keepalive, so a body over 64 KiB (some 10,000 Hebrew letters in "other")
// ends as "not known"; turn keepalive off for this call if that ever happens.
async function declare(baseUrl: string, formdata: string): Promise<Outcome | undefined> {
  try {
    const answer = declared.parse(
      await call(baseUrl, 'core_form_dynamic_form', { form: DECLARATION_FORM, formdata }),
    );
    if (answer.submitted) return undefined;
    const doc = new DOMParser().parseFromString(answer.html, 'text/html');
    const text = [...doc.querySelectorAll('.invalid-feedback')].map(words).filter(Boolean);
    return { kind: 'declRefused', text: text.join(' ') || undefined };
  } catch (error) {
    const out = error instanceof MoodleError && error.code === 'NOT_LOGGED_IN';
    return { kind: out ? 'login' : 'declUnknown' };
  }
}

interface Send {
  baseUrl: string;
  cmid: number;
  title: string;
  /** Who the form was read for when the file was chosen. */
  userId: string;
  file: File;
  /** As the student saw them, and what they answered. */
  questions: Question[];
  answers: Answers;
  /** Aborted before the save: nothing more is sent. */
  signal: AbortSignal;
  /** It became late, and the student has not been told. */
  newlyLate: () => boolean;
  onStep: (step: Step) => void;
  onProgress: (loaded: number, total: number) => void;
}

async function send(to: Send): Promise<Outcome> {
  const { baseUrl, cmid, file, signal } = to;
  let name: string;
  let form: HandForm;
  try {
    to.onStep('check');
    // The first reading may be an hour old, and its draft area is not used again.
    const read = await readForm(baseUrl, cmid, to.title, signal);
    if (typeof read === 'string') return { kind: 'case', why: read };
    if (read.userId !== to.userId) return { kind: 'case', why: 'unknown' };
    form = read;
    // The student answered other questions than these.
    if (!sameQuestions(to.questions, form.questions)) return { kind: 'questions', form };
    if (to.newlyLate()) return { kind: 'late' };
    const problem = await checkFile(file, form.limits);
    if (problem) return { kind: 'file', problem, form };
    signal.throwIfAborted();
    to.onStep('upload');
    const uploaded = await upload(baseUrl, form, file, signal, to.onProgress);
    if (typeof uploaded !== 'string') return uploaded;
    name = uploaded;
    signal.throwIfAborted();
  } catch (error) {
    if (signal.aborted) return { kind: 'cancelled' };
    if (!(error instanceof MoodleError)) throw error;
    return { kind: error.code === 'NOT_LOGGED_IN' ? 'login' : 'load' };
  }
  // From here nothing stops it, and only Moodle says what happened.
  if (form.declaration) {
    to.onStep('declare');
    const stopped = await declare(baseUrl, declarationData(form.declaration, to.answers, cmid));
    if (stopped) return stopped;
  }
  to.onStep('save');
  const ticked = form.questions.some((q) => q.part === 'originality' && to.answers[q.name]);
  await request(`${baseUrl}/mod/assign/view.php`, {
    method: 'POST',
    body: new URLSearchParams([
      ...(ticked ? [['originality-checkbox-form', 'true'] as [string, string]] : []),
      ...form.fields,
      ...answerFields(form.questions, to.answers),
    ]),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => undefined);
  to.onStep('result');
  const judged = await readResult(baseUrl, cmid, name);
  return form.declaration && judged.kind === 'unknown' ? { ...judged, declared: true } : judged;
}

/** Once. One lock for all the dashboard tabs, or two of them could hand in the same task twice. */
export async function handIn(to: Send): Promise<Outcome> {
  return await navigator.locks.request('hand-in', { ifAvailable: true }, async (lock) =>
    lock ? send(to) : { kind: 'busy' as const },
  );
}
