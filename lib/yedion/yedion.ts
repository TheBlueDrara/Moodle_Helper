/** Reading the tests page of מידע-נט (Yedion). Only the tests table is ever read. */
/** The whole site: addresses don't tell its pages apart, so pages are recognised by content. */
export const YEDION_ORIGIN = 'https://wwwi.colman.ac.il/*';
/** The link Moodle itself uses: no second login for someone logged in to Moodle. */
export const YEDION_LOGIN = 'https://wwwi.colman.ac.il/yedion/login.aspx';

export type FileKind = 'solution' | 'notebook';

export interface Test {
  key: string;
  course: string;
  lecturer: string;
  name: string;
  sitting: string;
  appealBy: string;
  grade: string;
  solution: boolean;
  notebook: boolean;
}

export interface TestsData {
  tests: Test[];
  /** ms */
  readAt: number;
  /** The last visit to the tests page could not be read, so `tests` is older. */
  unreadable?: true;
}

const HEADING = 'הצגת מחברות - בחינה';
export const EXAMS_HEADING = 'תוכנית בחינות והגשות';
export const SEMESTERS_HEADING = 'רשימת מערכת שעות';
export const GRADES_HEADING = 'רשימת ציונים';

// The starts of the header texts. The appeal column is left out on purpose.
const COLUMNS = {
  course: 'נושא',
  lecturer: 'שם מרצה',
  name: 'סוג מקצוע',
  sitting: 'מועד',
  appealBy: 'תאריך אחרון לערעור',
  grade: 'הציון',
  solution: 'שאלון',
  notebook: 'מחברת',
};
type Column = keyof typeof COLUMNS;
const REQUIRED: Column[] = ['course', 'name', 'grade', 'solution', 'notebook'];

export function cellText(cell: Element | undefined): string {
  if (!cell) return '';
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll('.LabelIn').forEach((label) => label.remove());
  // The site writes ` for ' and `` for ".
  return (copy.textContent ?? '')
    .replaceAll('``', '"')
    .replaceAll('`', "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function fileButton(cell: Element | undefined) {
  // Callers pass only the two file columns. The text check is a second guard against appeals.
  return [...(cell?.querySelectorAll('button') ?? [])].find((b) => !cellText(b).includes('ערעור'));
}

function readRows(document: Document) {
  const headings = [...document.querySelectorAll('h1, h2, h3')];
  if (!headings.some((h) => cellText(h).includes(HEADING))) return undefined;

  for (const table of document.querySelectorAll('.Table')) {
    // The header row is in the table, or right before it.
    const header = table.querySelector('.Th') ?? table.previousElementSibling;
    const headers = [...(header?.children ?? [])].map(cellText);
    const at = (column: Column) => headers.findIndex((h) => h.startsWith(COLUMNS[column]));
    if (REQUIRED.some((column) => at(column) < 0)) continue;

    const rows = [...table.querySelectorAll(':scope > .Tr:not(.Th)')];
    if (!rows.length && table.querySelector('.Tr:not(.Th)')) return 'unreadable';
    const seen = new Map<string, number>();
    return rows.map((row) => {
      const cell = (column: Column) => row.children[at(column)];
      const text = (column: Column) => cellText(cell(column));
      const buttons = {
        solution: fileButton(cell('solution')),
        notebook: fileButton(cell('notebook')),
      };
      const id = [text('course'), text('name'), text('sitting')].join('|');
      const count = (seen.get(id) ?? 0) + 1;
      seen.set(id, count);
      const test: Test = {
        key: count > 1 ? `${id}|${count}` : id,
        course: text('course'),
        lecturer: text('lecturer'),
        name: text('name'),
        sitting: text('sitting'),
        appealBy: text('appealBy'),
        grade: text('grade'),
        solution: !!buttons.solution,
        notebook: !!buttons.notebook,
      };
      return { test, buttons };
    });
  }
  return 'unreadable';
}

export type Step = 'menu' | 'run';

const PAGES = {
  tests: HEADING,
  exams: EXAMS_HEADING,
  semesters: SEMESTERS_HEADING,
  courseGrades: GRADES_HEADING,
};

/**
 * The button that leads on to the tests, the exam plan, the timetable list or the grades list: the
 * menu's, then "run" on the page it opens. Never on the contact form, whose "run" sends a message.
 */
export function findStep(
  document: Document,
  page: keyof typeof PAGES = 'tests',
): { step: Step; button: HTMLButtonElement } | undefined {
  const headings = [...document.querySelectorAll('h1, h2, h3')].map(cellText);
  if (headings.some((h) => h.includes('פניה למרצה'))) return undefined;
  const named = (text: string) =>
    [...document.querySelectorAll('button')].filter((b) => cellText(b) === text);
  const heading = PAGES[page];
  if (!headings.some((h) => h.includes(heading))) {
    const [button] = named(heading);
    return button && { step: 'menu', button };
  }
  const [button, ...more] = named('ביצוע');
  return !document.querySelector('.Table') && button && !more.length
    ? { step: 'run', button }
    : undefined;
}

/** Undefined when this is not the tests page. */
export function readTests(document: Document): Test[] | 'unreadable' | undefined {
  // Before "run" there is no table yet, which is not a table that cannot be read.
  if (findStep(document)?.step === 'run') return undefined;
  const rows = readRows(document);
  return Array.isArray(rows) ? rows.map((row) => row.test) : rows;
}

/** The site's own button for one of a test's files. */
export function findButton(document: Document, key: string, kind: FileKind) {
  const rows = readRows(document);
  if (!Array.isArray(rows)) return undefined;
  return rows.find((row) => row.test.key === key)?.buttons[kind] ?? undefined;
}
