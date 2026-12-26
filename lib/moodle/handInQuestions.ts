/**
 * Moodle's own questions on the submission form (docs/MVP-REST.md, part B): reading the standard
 * fields, and what is sent for them. Answers are never saved or logged.
 */
import { plainText } from './items';

/** A piece of a tick's text; only links are kept from its HTML. */
export interface Piece {
  text: string;
  href?: string;
}

export interface Question {
  name: string;
  /** 'many': several answers, and the answer is their values joined with ",". */
  kind: 'radio' | 'select' | 'tick' | 'many' | 'text' | 'long';
  /** The college's declaration or originality tick (declaration.ts), not Moodle's own question. */
  part?: 'declaration' | 'originality';
  /** Shown only while that question is shown and its answer has this value. */
  when?: { name: string; value: string };
  /** Paragraphs above the question. */
  before?: Piece[][];
  /** Moodle's words. A tick may have none besides `text`. */
  label: string;
  /** Radio, select and many. */
  options?: { value: string; label: string }[];
  /** Tick: the words beside the box. */
  text?: Piece[];
  /** Tick: what is sent when ticked, and when not (missing: nothing). */
  on?: string;
  off?: string;
  required: boolean;
  help?: string;
  maxlength?: number;
  /** Text: what the field holds at first. */
  initial?: string;
  /** `initial` is the student's name. */
  named?: true;
}

/** By field name. A tick is here only when ticked. */
export type Answers = Record<string, string>;

const NAME_LABEL = /^(שם|שם מלא|שם הסטודנט)\s*[:：]?\s*\*?$/;
// Date pickers, editors, file fields and lists with several answers.
const COMPOUND = /\[(day|month|year|hour|minute|enabled|text|format|itemid|)\]$/;
export const ITEM = '[id^="fitem_"], [id^="fgroup_"], [data-groupname], .row.fitem';
const UNSEEN =
  '.sr-only, .visually-hidden, .accesshide, .form-label-addon, script, style, input, select, textarea, button';
const REQUIRED = /^\s*(required|נדרש|חובה|שדה חובה)/i;

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The words of an element, without icons, fields and what only a screen reader is told. */
export function words(element: Element | null | undefined): string {
  if (!element) return '';
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(UNSEEN).forEach((x) => x.remove());
  return squash(copy.textContent ?? '');
}

export function pieces(element: Element, baseUrl: string): Piece[] {
  const found: Piece[] = [];
  const walk = (node: Node, href?: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ');
      const last = found.at(-1);
      if (last && last.href === href) last.text += text;
      else found.push({ text, ...(href && { href }) });
      return;
    }
    if (!(node instanceof Element) || node.matches(UNSEEN)) return;
    let next = href;
    if (node.matches('a[href]')) {
      try {
        const url = new URL(node.getAttribute('href')!, `${baseUrl}/mod/assign/view.php`);
        if (url.protocol === 'https:' || url.protocol === 'http:') next = url.href;
      } catch {
        // Not an address: plain words.
      }
    }
    node.childNodes.forEach((child) => walk(child, next));
    // Or two paragraphs' words stick together.
    if (node.matches('p, div, li, br')) walk(element.ownerDocument.createTextNode(' '), next);
  };
  element.childNodes.forEach((child) => walk(child));
  return found.map((p) => ({ ...p, text: p.text.replace(/ +/g, ' ') })).filter((p) => p.text);
}

/** The label beside a tick or a radio, not the title column's. */
const beside = (form: Element, field: Element) =>
  field.closest('label') ??
  [...form.querySelectorAll('label')].find(
    (l) => field.id && l.htmlFor === field.id && !l.closest('.col-form-label'),
  );

/** The field's title, as the form writes it above or beside the field. */
export const title = (item: Element | null) =>
  words(
    item?.querySelector('legend') ??
      item?.querySelector('.col-form-label label, .col-form-label p, .col-form-label span') ??
      item?.querySelector('.col-form-label'),
  );

const isRequired = (fields: Element[], item: Element | null) =>
  fields.some((f) => f.hasAttribute('required') || f.getAttribute('aria-required') === 'true') ||
  !!item?.querySelector('.req') ||
  [...(item?.querySelectorAll('[title], [aria-label], img[alt]') ?? [])].some((x) =>
    REQUIRED.test(
      x.getAttribute('title') ?? x.getAttribute('aria-label') ?? x.getAttribute('alt') ?? '',
    ),
  );

function helpOf(item: Element | null) {
  const texts = [
    ...(item?.querySelectorAll('[data-content], [data-bs-content], .form-text') ?? []),
  ].map((x) =>
    squash(
      plainText(x.getAttribute('data-content') ?? x.getAttribute('data-bs-content') ?? x.innerHTML),
    ),
  );
  return texts.filter(Boolean).join(' ');
}

/** The JSON object that starts at the first brace, braces inside strings not counted. */
export function cutObject(text: string): string | undefined {
  const start = text.indexOf('{');
  let depth = 0;
  let quoted = false;
  for (let i = start; i >= 0 && i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(start, i + 1);
  }
}

/** Whether a page script shows or hides one of these by another answer. Unreadable rules count. */
function dependent(doc: Document, names: string[]) {
  const scripts = [...doc.querySelectorAll('script')].map((s) => s.textContent).join('\n');
  return scripts
    .split('initFormDependencies(')
    .slice(1)
    .some((part) => {
      // PHP writes "no rules" as an empty list.
      if (/^[^{]*?\[\s*\]\s*\)/.test(part)) return false;
      const rules = cutObject(part);
      return !rules || names.some((name) => rules.includes(JSON.stringify(name)));
    });
}

/**
 * The questions of the fields called `names`, in Moodle's order, the statement last. Undefined when
 * any of them is not a plain standard field: then the task is handed in on Moodle.
 */
export function readQuestions(
  form: Element,
  names: string[],
  author: string,
  baseUrl: string,
): Question[] | undefined {
  if (!names.length) return [];
  const all = [...form.querySelectorAll<HTMLInputElement>('input, select, textarea, button')];
  const items = new Set<Element>();
  const found: { question: Question; first: Element }[] = [];
  const groups: string[] = [];

  for (const name of names) {
    const named = all.filter((f) => f.getAttribute('name') === name);
    if (COMPOUND.test(name)) return undefined;
    if (named.some((f) => f.hasAttribute('disabled') || f.hasAttribute('readonly'))) {
      return undefined;
    }
    const types = named.map((f) =>
      f.tagName === 'INPUT'
        ? (f.getAttribute('type') ?? 'text').toLowerCase()
        : f.tagName.toLowerCase(),
    );
    // An "advanced checkbox": a hidden field says what an unticked box sends.
    const hidden = types.join() === 'hidden,checkbox' ? named[0] : undefined;
    const fields = hidden ? named.slice(1) : named;
    const [field] = fields;
    const item = field!.closest(ITEM);
    // Two questions in one place would share their title.
    if (item && items.has(item)) return undefined;
    if (item) {
      items.add(item);
      groups.push(item.getAttribute('data-groupname') ?? name);
    }
    const help = helpOf(item);
    const base = { name, required: false, ...(help && { help }) };
    let question: Question;

    if (types.every((type) => type === 'radio')) {
      const options = fields.map((f) => ({
        value: f.getAttribute('value') ?? 'on',
        label: words(beside(form, f)),
      }));
      question = { ...base, kind: 'radio', label: title(item), options, required: true };
      if (!question.label || options.some((o) => !o.label)) return undefined;
    } else if (fields.length !== 1) {
      return undefined;
    } else if (types.at(-1) === 'checkbox') {
      const label = beside(form, field!);
      let text = label ? pieces(label, baseUrl) : [];
      const own = squash(text.map((p) => p.text).join(''));
      let heading = title(item);
      if (!own && heading) text = [{ text: heading }];
      if (!own || heading === own) heading = '';
      if (!text.length) return undefined;
      question = {
        ...base,
        kind: 'tick',
        label: heading,
        text,
        on: field!.getAttribute('value') ?? '1',
        ...(hidden && { off: hidden.getAttribute('value') ?? '' }),
        required: name === 'submissionstatement' || isRequired(fields, item),
      };
    } else {
      const label = title(item) || words(beside(form, field!));
      if (!label) return undefined;
      if (types[0] === 'select') {
        if (field!.hasAttribute('multiple')) return undefined;
        const listed = [...field!.querySelectorAll('option')];
        // Moodle lets it stay empty: "which tool?" after "no" must not hold the student back.
        const optional =
          !isRequired(fields, item) && listed.some((o) => o.getAttribute('value') === '');
        const options = listed
          // An empty value is Moodle's own "choose": ours says that.
          .filter((o) => o.getAttribute('value') !== '' && !o.hasAttribute('disabled'))
          .map((o) => ({
            value: o.getAttribute('value') ?? squash(o.textContent ?? ''),
            label: squash(o.textContent ?? ''),
          }));
        if (!options.length) return undefined;
        question = { ...base, kind: 'select', label, options, required: !optional };
      } else if (types[0] === 'text' || types[0] === 'textarea') {
        const long = types[0] === 'textarea';
        const value = long ? (field!.textContent ?? '') : (field!.getAttribute('value') ?? '');
        const max = Number(field!.getAttribute('maxlength'));
        const fill = !value && !long && NAME_LABEL.test(label) ? author : '';
        question = {
          ...base,
          kind: long ? 'long' : 'text',
          label,
          required: isRequired(fields, item),
          ...(max > 0 && { maxlength: max }),
          ...((value || fill) && { initial: value || fill }),
          ...(fill && { named: true }),
        };
      } else {
        return undefined;
      }
    }
    found.push({ question, first: named[0]! });
  }

  if (dependent(form.ownerDocument, [...names, ...groups])) return undefined;

  const before = (a: Element, b: Element) =>
    a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  found.sort((a, b) => before(a.first, b.first));
  // Moodle's free text between the fields belongs to the question after it.
  for (const element of form.querySelectorAll(
    '[data-fieldtype="static"], [data-fieldtype="html"]',
  )) {
    const item = element.closest(ITEM) ?? element;
    if (item.querySelector('input, select, textarea')) continue;
    const text = [title(item), words(element)].filter(Boolean).join(' ');
    const next = found.find((f) => before(item, f.first) < 0) ?? found.at(-1)!;
    if (text) next.question.help = [text, next.question.help].filter(Boolean).join(' ');
  }
  const last = (q: Question) => Number(q.name === 'submissionstatement');
  return found.map((f) => f.question).sort((a, b) => last(a) - last(b));
}

export const initialAnswers = (questions: Question[]): Answers =>
  Object.fromEntries(questions.flatMap((q) => (q.initial ? [[q.name, q.initial]] : [])));

const asked = (q: Question) =>
  JSON.stringify([
    q.name,
    q.kind,
    q.label,
    q.text,
    q.required,
    q.options,
    q.on,
    q.off,
    q.part,
    q.when,
    q.before,
  ]);

export const sameQuestions = (a: Question[], b: Question[]) =>
  a.length === b.length && a.every((q, i) => asked(q) === asked(b[i]!));

/** The answers to a newer reading of the form: kept only where the question is identical. */
export function keptAnswers(older: Question[], answers: Answers, newer: Question[]): Answers {
  const kept = initialAnswers(newer);
  for (const q of newer) {
    if (!older.some((o) => asked(o) === asked(q))) continue;
    delete kept[q.name];
    if (answers[q.name] !== undefined) kept[q.name] = answers[q.name]!;
  }
  return kept;
}

export function isShown(q: Question, questions: Question[], answers: Answers): boolean {
  if (!q.when) return true;
  const { name, value } = q.when;
  const parent = questions.find((p) => p.name === name);
  return (
    !!parent && isShown(parent, questions, answers) && !!answers[name]?.split(',').includes(value)
  );
}

/** What is still missing, by field name, as a message name. */
export function missingAnswers(questions: Question[], answers: Answers): Record<string, string> {
  return Object.fromEntries(
    questions.flatMap((q) => {
      const value = answers[q.name];
      if (!q.required || value?.trim() || !isShown(q, questions, answers)) return [];
      if (q.kind === 'radio' || q.kind === 'select') return [[q.name, 'handPickAnswer']];
      return [[q.name, q.kind === 'tick' ? 'handTickIt' : 'handFill']];
    }),
  );
}

/** What the submission form sends for Moodle's own questions, as a browser would. */
export function answerFields(questions: Question[], answers: Answers): [string, string][] {
  return questions.flatMap((q): [string, string][] => {
    if (q.part) return [];
    const value = q.kind === 'tick' ? (answers[q.name] ? q.on : q.off) : (answers[q.name] ?? '');
    return value === undefined ? [] : [[q.name, value]];
  });
}
