/**
 * The help tab's guides (docs/HELP-TAB.md). The texts are `g_<slug>_…` in messages.json and the
 * pictures public/help/<slug>-<n>.png.
 */
export interface Step {
  /** A muted line, `g_<slug>_<n>n`. */
  note?: true;
  /** Not a screenshot: the picture and its alt text say "איור". */
  drawing?: true;
  /** A link to NotebookLM in the middle of the sentence, which ends in `g_<slug>_<n>b`. */
  link?: true;
  /** An animation that plays on a press, `<slug>-<n>.gif`. Its note comes after the button. */
  demo?: true;
}

export interface Guide {
  slug: string;
  /** The message with the group's name. The groups stand in the order of the list. */
  group: string;
  /** The tone of its block: a tab's. */
  tone: string;
  /** Where one starts, for the line under the title. */
  start?: 'tasks' | 'tests' | 'files' | 'recordings' | 'week' | 'posts/help';
  /** `g_<slug>_i`: a line of its own instead. */
  intro?: true;
  steps: Step[];
}

const note = { note: true } as const;
const drawing = { drawing: true } as const;

const start = { group: 'helpGroupStart', tone: 'help' };
const tasks = { group: 'tabTasks', tone: 'tasks', start: 'tasks' } as const;
const tests = { group: 'tabTests', tone: 'tests', start: 'tests' } as const;
const files = { group: 'tabFiles', tone: 'files' } as const;

export const GUIDES: Guide[] = [
  { slug: 'yedion', ...start, start: 'tests', steps: [note, note, note, { ...note, ...drawing }] },
  { slug: 'popup', ...start, steps: [{ ...note, ...drawing }, {}, {}] },
  { slug: 'reminders', ...start, steps: [{}, note, {}] },
  { slug: 'own-task', ...tasks, steps: [{}, {}, {}] },
  { slug: 'hand-in', ...tasks, steps: [{}, note, {}, {}] },
  { slug: 'score', ...tests, steps: [note, {}, {}, note] },
  { slug: 'needed', ...tests, steps: [{}, {}, {}] },
  {
    slug: 'notebook',
    ...files,
    intro: true,
    steps: [note, {}, { ...drawing, link: true }, { ...note, ...drawing, demo: true }],
  },
  { slug: 'pack', ...files, start: 'files', steps: [{}, {}, {}] },
  {
    slug: 'recording',
    group: 'tabRecordings',
    tone: 'recordings',
    start: 'recordings',
    steps: [{}, note, note],
  },
  {
    slug: 'calendar',
    group: 'tabWeek',
    tone: 'week',
    start: 'week',
    steps: [{}, note, { ...note, ...drawing }, drawing],
  },
  { slug: 'ask', group: 'tabPosts', tone: 'posts', start: 'posts/help', steps: [{}, {}, {}, {}] },
];

/** The start of a guide's message names: Chrome takes no "-" in them. */
export const guideKey = (slug: string) => `g_${slug.replace('-', '_')}`;
