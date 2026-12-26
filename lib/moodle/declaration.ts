/**
 * The college's AI declaration and originality tick, which its add-ons put outside Moodle's form
 * (docs/DECLARATION.md). It is a statement in the student's name: anything that is not exactly the
 * known form is filled in on Moodle. Answers are never saved or logged.
 */
import {
  cutObject,
  ITEM,
  pieces,
  title,
  words,
  type Answers,
  type Piece,
  type Question,
} from './handInQuestions';

export const ORIGINALITY = 'originality-checkbox';
/** What `core_form_dynamic_form` calls the declaration's form: single backslashes. */
export const DECLARATION_FORM = '\\local_declaration\\local\\declaration_options_form';
const MARKER = '_qf__local_declaration_local_declaration_options_form';
const MULTI = '_qf__force_multiselect_submission';
/** Every field of the declaration's form, in its order. */
const FIELDS = [
  'hidden id',
  'hidden sesskey',
  `hidden ${MARKER}`,
  'select ai_assistance',
  'hidden ai_purposes',
  'multiple ai_purposes[]',
  'textarea other_use',
  'hidden ai_tools_used',
  'multiple ai_tools_used[]',
  'textarea other_ai_tool',
  'textarea studentname',
  'submit submitbutton',
];
/** The page's one rule: these are disabled after "no". */
const RULE = {
  ai_assistance: { eq: [[['ai_purposes[]', 'other_use', 'ai_tools_used[]', 'other_ai_tool']]] },
};
/** The two lists, each with its text for "other". */
const LISTS = [
  ['ai_purposes', 'other_use'],
  ['ai_tools_used', 'other_ai_tool'],
] as const;

export interface College {
  questions: Question[];
  /** The declaration form's own hidden fields. Missing: there is no declaration. */
  fields?: [string, string][];
}

const scripts = (doc: Document) =>
  [...doc.querySelectorAll('script')].map((s) => s.textContent).join('\n');

const kindOf = (field: Element) => {
  if (field.tagName === 'INPUT') return (field.getAttribute('type') ?? 'text').toLowerCase();
  if (field.tagName === 'SELECT' && field.hasAttribute('multiple')) return 'multiple';
  return field.tagName.toLowerCase();
};

function hasRule(doc: Document, formId: string) {
  const rules = scripts(doc)
    .split('initFormDependencies(')
    .slice(1)
    .filter((part) => /^\s*Y\s*,\s*["']([^"']*)["']/.exec(part)?.[1] === formId);
  try {
    return (
      rules.length === 1 &&
      JSON.stringify(JSON.parse(cutObject(rules[0]!) ?? '')) === JSON.stringify(RULE)
    );
  } catch {
    return false;
  }
}

function readDeclaration(
  container: Element,
  baseUrl: string,
  cmid: number,
  sesskey: string,
  author: string,
): College | undefined {
  const forms = container.querySelectorAll('form');
  const form = forms[0];
  // `form.id` is the field named "id".
  const formId = form?.getAttribute('id');
  if (forms.length !== 1 || !form || !formId) return;
  const all = [...form.querySelectorAll('input, select, textarea, button')];
  const names = all.map((f) => `${kindOf(f)} ${f.getAttribute('name')}`);
  if (names.join() !== FIELDS.join()) return;
  if (all.some((f) => f.hasAttribute('disabled') || f.hasAttribute('readonly'))) return;
  const [id, key, marker, ai, , purposes, otherUse, , tools, otherTool, student] = all;
  const value = (f: Element) => f.getAttribute('value') ?? '';
  const to = new URL(form.getAttribute('action') ?? '', `${baseUrl}/`);
  const call = [
    ...scripts(form.ownerDocument).matchAll(
      /require\(\s*\[\s*'local_declaration\/submit_declaration'\s*\][^;]*?\.init\(\s*(\d+)\s*\)/g,
    ),
  ];
  if (
    value(id!) !== String(cmid) ||
    value(key!) !== sesskey ||
    value(marker!) !== '1' ||
    value(all[4]!) !== MULTI ||
    value(all[7]!) !== MULTI ||
    form.getAttribute('method')?.toLowerCase() !== 'post' ||
    `${to.origin}${to.pathname}` !== `${baseUrl}/mod/assign/view.php` ||
    !hasRule(form.ownerDocument, formId) ||
    !call.length ||
    call.some((found) => found[1] !== String(cmid))
  ) {
    return;
  }

  const options = (select: Element) =>
    [...select.querySelectorAll('option')].map((o) => ({
      value: o.getAttribute('value') ?? '',
      label: words(o),
    }));
  const usable = (list: { value: string; label: string }[]) =>
    new Set(list.map((o) => o.value)).size === list.length &&
    list.every((o) => o.label && o.value && !o.value.includes(','));
  const yesNo = options(ai!);
  const lists = [options(purposes!), options(tools!)];
  if (
    yesNo
      .map((o) => o.value)
      .sort()
      .join() !== '0,1' ||
    !usable(yesNo)
  )
    return;
  if (!lists.every((list) => usable(list) && /^(אחר|other)$/i.test(byValue(list, '0')))) return;

  const labels = [ai, purposes, otherUse, tools, otherTool, student].map((f) =>
    title(f!.closest(ITEM)),
  );
  if (!labels.every(Boolean)) return;

  const ask = (i: number, q: Omit<Question, 'label' | 'part'>): Question => ({
    ...q,
    label: labels[i]!,
    part: 'declaration',
  });
  const yes = { name: 'ai_assistance', value: '1' };
  // "Other" goes last: it opens a text under the list.
  const many = (i: number, name: string, list: { value: string; label: string }[]) =>
    ask(i, {
      name,
      kind: 'many',
      options: [...list.filter((o) => o.value !== '0'), ...list.filter((o) => o.value === '0')],
      required: false,
      when: yes,
    });
  const other = (i: number, name: string, list: string) =>
    ask(i, { name, kind: 'long', required: false, when: { name: list, value: '0' } });
  const own = student!.textContent?.trim();
  const text = [...container.querySelectorAll('.declaration-text')]
    .map((element) => pieces(element, baseUrl))
    .filter(hasWords);
  return {
    fields: [id!, key!, marker!].map((f) => [f.getAttribute('name')!, value(f)]),
    questions: [
      ask(0, { name: 'ai_assistance', kind: 'radio', options: yesNo, required: true }),
      many(1, 'ai_purposes[]', lists[0]!),
      other(2, 'other_use', 'ai_purposes[]'),
      many(3, 'ai_tools_used[]', lists[1]!),
      other(4, 'other_ai_tool', 'ai_tools_used[]'),
      ask(5, {
        name: 'studentname',
        kind: 'text',
        required: true,
        ...(text.length && { before: text }),
        ...((own || author) && { initial: own || author }),
        ...(!own && author && { named: true }),
      }),
    ],
  };
}

const byValue = (list: { value: string; label: string }[], value: string) =>
  list.find((o) => o.value === value)?.label ?? '';

const hasWords = (text: Piece[]) => text.some((piece) => piece.text.trim());

/** The originality tick: its last paragraph, with the link, stands beside the box. */
function readOriginality(box: Element, baseUrl: string): Question | undefined {
  const doc = box.ownerDocument;
  const labels = doc.querySelectorAll(`label[for="${ORIGINALITY}"]`);
  const call =
    /require\(\s*\[\s*'plagiarism_originality\/submissions'\s*\][^;]*?\.submissions\(\s*\)/;
  if (
    kindOf(box) !== 'checkbox' ||
    box.hasAttribute('name') ||
    box.hasAttribute('disabled') ||
    !box.closest('.originality-disclosure') ||
    labels.length !== 1 ||
    !call.test(scripts(doc))
  ) {
    return;
  }
  const lines = [doc.createElement('span')];
  for (const node of labels[0]!.childNodes) {
    if (node.nodeName === 'BR') lines.push(doc.createElement('span'));
    else lines.at(-1)!.append(node.cloneNode(true));
  }
  const paragraphs = lines.map((line) => pieces(line, baseUrl)).filter(hasWords);
  const text = paragraphs.pop();
  if (!text) return;
  return {
    name: ORIGINALITY,
    part: 'originality',
    kind: 'tick',
    label: '',
    ...(paragraphs.length && { before: paragraphs }),
    text,
    on: 'true',
    required: true,
  };
}

/**
 * What is asked outside the submission form `form`. Undefined: something there is not understood,
 * and without it the file would be handed in with no declaration.
 */
export function readCollege(
  doc: Document,
  form: Element,
  baseUrl: string,
  cmid: number,
  sesskey: string,
  author: string,
): College | undefined {
  const containers = doc.querySelectorAll('.declaration-form');
  const boxes = doc.querySelectorAll(`[id="${ORIGINALITY}"]`);
  if (containers.length > 1 || boxes.length > 1) return;
  const [container] = containers;
  const [box] = boxes;
  if (form.contains(container ?? null) || form.contains(box ?? null)) return;
  const declaration = container && readDeclaration(container, baseUrl, cmid, sesskey, author);
  const originality = box && readOriginality(box, baseUrl);
  if ((container && !declaration) || (box && !originality)) return;
  const inner = container?.querySelector('form');
  const more = [...doc.querySelectorAll('[role="main"] :is(input, select, textarea)')].some(
    (x) =>
      x !== box &&
      !form.contains(x) &&
      !inner?.contains(x) &&
      !/^(hidden|submit|button|search)$/.test(x.getAttribute('type') ?? '') &&
      // "Jump to...", the list of the course's activities.
      x.getAttribute('name') !== 'jump',
  );
  if (more) return;
  return {
    ...(declaration && { fields: declaration.fields }),
    questions: [...(declaration?.questions ?? []), ...(originality ? [originality] : [])],
  };
}

/** The declaration as Moodle's page sends it (`core_form_dynamic_form`). */
export function declarationData(
  fields: [string, string][],
  answers: Answers,
  cmid: number,
): string {
  const data = new URLSearchParams();
  if (answers[ORIGINALITY]) data.append('originality-checkbox-form', 'true');
  for (const [name, value] of fields) data.append(name, value);
  const used = answers.ai_assistance ?? '';
  data.append('ai_assistance', used);
  for (const [list, other] of LISTS) {
    data.append(list, MULTI);
    // Disabled on Moodle's page after "no", so not sent.
    if (used !== '1') continue;
    const picked = answers[`${list}[]`]?.split(',') ?? [];
    picked.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const value of picked) data.append(`${list}[]`, value);
    data.append(other, picked.includes('0') ? (answers[other] ?? '') : '');
  }
  data.append('studentname', answers.studentname?.trim() ?? '');
  data.append('cmid', String(cmid));
  return data.toString();
}
