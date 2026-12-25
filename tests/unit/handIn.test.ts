import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkFile,
  handIn,
  judgeResult,
  judgeView,
  parseForm,
  type HandForm,
} from '../../lib/moodle/handIn';
import {
  answerFields,
  initialAnswers,
  keptAnswers,
  missingAnswers,
  sameQuestions,
} from '../../lib/moodle/handInQuestions';
import { assignEdit, assignView, fgroup, fitem, HAND_CMID, QUESTIONS } from '../e2e/mockMoodle';

const BASE = 'https://mock.colman.ac.il';
const TITLE = 'מטלה להגשה';
const view = (page = {}) => judgeView(assignView(page), HAND_CMID, TITLE);
const form = (page = {}) => parseForm(assignEdit(page), BASE, HAND_CMID, TITLE);
const LOGIN = '<body id="page-login-index"><form></form></body>';

describe('the task page', () => {
  it('opens the form only for a task that was never handed in', () => {
    expect(view()).toBe('form');
    expect(view({ state: 'new' })).toBe('form');
    expect(view({ state: 'reopened' })).toBe('form');
    expect(view({ button: 'Add submission' })).toBe('form');
  });

  // Not seen on the real site: a missing class must not read as "unknown".
  it('opens the form when the state cell has no class at all', () => {
    expect(assignView()).toContain('<td>ללא הגשה</td>');
    expect(view()).toBe('form');
  });

  it.each([
    ['handedIn', { state: 'submitted' }],
    ['draftExists', { state: 'draft' }],
    ['draftExists', { file: 'x.pdf' }],
    ['noWay', { button: '' }],
    ['unknown', { state: 'somethingelse' }],
    // Opening a timed task's form starts its clock: an unknown button is never followed.
    ['unknown', { button: 'התחלת המטלה' }],
    ['timeLimit', { row: '<tr><th>מגבלת זמן</th><td>שעה</td></tr>' }],
    ['timeLimit', { row: '<tr><th>Time limit</th><td>1 hour</td></tr>' }],
    ['group', { row: '<tr><th>קבוצה</th><td>3</td></tr>' }],
    ['unknown', { cmid: 601 }],
    ['unknown', { title: 'מטלה אחרת' }],
  ])('%s', (why, page) => {
    expect(view(page)).toBe(why);
  });

  it('knows a login page and a page that is something else', () => {
    expect(() => view_(LOGIN)).toThrow('NOT_LOGGED_IN');
    expect(view_('<body id="page-my-index">')).toBe('unknown');
  });
  const view_ = (html: string) => judgeView(html, HAND_CMID, TITLE);
});

describe('the form', () => {
  it('is sent with exactly its hidden fields and the save button', () => {
    const read = form() as HandForm;
    expect(read.fields.map(([name]) => name)).toEqual([
      'lastmodified',
      'id',
      'userid',
      'action',
      'sesskey',
      '_qf__mod_assign_submission_form',
      'mform_isexpanded_id_submissionheader',
      'files_filemanager',
      'submitbutton',
    ]);
    expect(read.upload).toMatchObject({
      itemid: '111',
      repo_id: '5',
      ctx_id: '55',
      author: 'סטודנט {לדוגמה} "x" \\',
    });
    expect(read.limits).toEqual({ max: 1_048_576, types: ['.pdf', '.docx'], many: false });
  });

  const text = '<textarea name="onlinetext_editor[text]"></textarea>';
  it.each([
    ['textOnly', { noFile: true, extra: text }],
    ['textFile', { extra: text }],
    ['unknown', { extra: '<input type="checkbox" name="submissionstatement">' }],
    ['unknown', { extra: '<input type="hidden" name="something" value="1">' }],
    ['unknown', { extra: '<select name="group"></select>' }],
    ['unknown', { noFile: true }],
    ['unknown', { cmid: 601 }],
    ['unknown', { settings: { itemid: 999 } }],
    ['unknown', { settings: { maxfiles: 0 } }],
    ['unknown', { settings: { filepicker: { repositories: {} } } }],
    ['draftExists', { settings: { list: [{ filename: 'x' }] } }],
  ])('leads to Moodle: %s %j', (why, page) => {
    expect(form(page)).toBe(why);
  });

  it('leads to Moodle when an add-on asks something outside the form', () => {
    const beside = (html: string) =>
      parseForm(assignEdit().replace('<form', `${html}<form`), BASE, HAND_CMID, TITLE);
    const main = (html: string) => beside(`<div role="main">${html}</div>`);
    expect(main('<form method="post"><select name="ai_assistance"></select></form>')).toBe(
      'declaration',
    );
    expect(main('<input type="checkbox" id="agree">')).toBe('declaration');
    expect(beside('<input type="checkbox" id="originality-checkbox">')).toBe('declaration');
    expect(beside('<div class="declaration-form"></div>')).toBe('declaration');
    // The list of the course's activities, and what is not a question.
    expect(main('<select name="jump"></select><input type="hidden" name="a">')).toBeTypeOf(
      'object',
    );
  });

  it('is never posted to another address', () => {
    const html = assignEdit().replace('action="/mod/assign/view.php"', 'action="/elsewhere.php"');
    expect(parseForm(html, BASE, HAND_CMID, TITLE)).toBe('unknown');
  });

  it('reads the limits', () => {
    const limits = (settings: object) => (form({ settings }) as HandForm).limits;
    const repos = { 5: { id: 5, type: 'upload' } };
    expect(
      limits({
        maxbytes: -1,
        maxfiles: -1,
        filepicker: { accepted_types: '*', repositories: repos },
      }),
    ).toEqual({ max: undefined, types: [], many: true });
    expect(limits({ areamaxbytes: 500, filepicker: { repositories: repos } })).toEqual({
      max: 500,
      types: [],
      many: false,
    });
  });
});

describe('the chosen file', () => {
  const limits = { max: 4, types: ['.pdf', '.tar.gz'], many: false };
  const check = (name: string, content = 'abc', own = limits) =>
    checkFile(new File([content], name), own);

  it('passes by ending and size', async () => {
    expect(await check('עבודה "סופית".PDF')).toBeUndefined();
    expect(await check('a.tar.gz')).toBeUndefined();
    expect(await check('a.pdf', 'abcd')).toBeUndefined();
    expect(await check('a', 'x'.repeat(100), { max: undefined!, types: [], many: false })).toBe(
      undefined,
    );
  });

  it('is refused when empty, too big, or of another kind', async () => {
    expect(await check('a.pdf', '')).toBe('empty');
    expect(await check('a.pdf', 'abcde')).toBe('big');
    expect(await check('a.pages')).toBe('type');
    expect(await check('a.pdf.exe')).toBe('type');
    expect(await check('pdf')).toBe('noEnding');
    expect(await check('.hidden')).toBe('noEnding');
  });
});

describe('what Moodle shows after the save', () => {
  const judge = (page: object, name = 'עבודה.pdf') =>
    judgeResult(assignView(page), BASE, HAND_CMID, name).kind;

  it('says handed in only with the state and the file', () => {
    expect(judge({ state: 'submitted', file: 'עבודה.pdf' })).toBe('done');
    expect(judge({ state: 'draft', file: 'עבודה.pdf' })).toBe('draft');
    expect(judge({ state: 'submitted' })).toBe('unknown');
    expect(judge({ state: 'draft' })).toBe('unknown');
    expect(judge({ state: 'submitted', file: 'אחר.pdf' })).toBe('unknown');
    expect(judge({ state: 'new', file: 'עבודה.pdf' })).toBe('unknown');
    expect(judge({ state: 'submitted', file: 'עבודה.pdf', cmid: 601 })).toBe('unknown');
    expect(judgeResult(LOGIN, BASE, HAND_CMID, 'a').kind).toBe('unknown');
  });

  it('finds a name with a space, a plus, a percent sign, Hebrew and quotes in the link', () => {
    for (const name of ['דוח סופי 100% + נספח "א" \'ב\'.pdf', 'a%20b.pdf', 'a+b c.pdf']) {
      expect(judge({ state: 'submitted', file: name }, name)).toBe('done');
    }
    expect(judge({ state: 'submitted', file: 'a b.pdf' }, 'a+b.pdf')).toBe('unknown');
  });

  it('takes no file from another site or area', () => {
    const html = assignView({ state: 'submitted', file: 'a.pdf' });
    for (const [from, to] of [
      ['href="/pluginfile.php', 'href="https://else.colman.ac.il/pluginfile.php'],
      ['assignsubmission_file', 'assignfeedback_file'],
    ]) {
      expect(judgeResult(html.replace(from!, to!), BASE, HAND_CMID, 'a.pdf').kind).toBe('unknown');
    }
  });
});

describe('sending', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends nothing while another tab is sending', async () => {
    vi.stubGlobal('navigator', {
      locks: { request: (_: string, __: object, run: (lock: null) => unknown) => run(null) },
    });
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    expect(await handIn({} as never)).toEqual({ kind: 'busy' });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("Moodle's questions", () => {
  const author = 'סטודנט {לדוגמה} "x" \\';
  const read = (extra: string) => (form({ extra }) as HandForm).questions;
  const advanced = (name: string, text: string) =>
    fitem(
      name,
      '',
      `<input type="hidden" name="${name}" value="0"><input type="checkbox" name="${name}" value="1" id="id_${name}"><label for="id_${name}">${text}</label>`,
    );
  const input = (name: string, label: string, more = '', required = '') =>
    fitem(name, label, `<input type="text" name="${name}" id="id_${name}" ${more}>`, required);
  const select = (name: string) =>
    fitem(
      name,
      'באיזה כלי?',
      `<select name="${name}" id="id_${name}"><option value="">בחירה</option><option value="a" selected>א</option><option value="b">ב</option></select>`,
    );
  const statement = fitem(
    'submissionstatement',
    '',
    '<input type="checkbox" name="submissionstatement" value="1" id="id_submissionstatement" required><label for="id_submissionstatement"><p>העבודה <b>שלי</b>, לפי <a href="/rules">התקנון</a>.</p><a href="javascript:alert(1)">כאן</a><img src=x onerror=1></label>',
  );

  it('are read as Moodle wrote them, and nothing is preselected', () => {
    const questions = read(QUESTIONS + select('tool'));
    expect(questions.map((q) => [q.name, q.kind, q.label, q.required])).toEqual([
      ['aiused', 'radio', 'האם נעשה שימוש בכלי AI?', true],
      ['fullname', 'text', 'שם מלא', false],
      // Moodle lets it stay empty.
      ['tool', 'select', 'באיזה כלי?', false],
    ]);
    expect(questions[2]!.options!.map((o) => o.value)).toEqual(['a', 'b']);
    expect(initialAnswers(questions)).toEqual({ fullname: author });
    expect(missingAnswers(questions, initialAnswers(questions))).toEqual({
      aiused: 'handPickAnswer',
    });
  });

  it('fill in the name only where the label means the student', () => {
    const label = (text: string) => read(input('x', text))[0]!.initial;
    for (const text of ['שם', 'שם מלא:', 'שם הסטודנט']) expect(label(text)).toBe(author);
    for (const text of ['שם הקובץ', 'שם המרצה', 'שם מלא של השותף', 'כינוי']) {
      expect(label(text)).toBeUndefined();
    }
    // What Moodle already holds stays.
    expect(read(input('x', 'שם מלא', 'value="ישראלה"'))[0]).toMatchObject({ initial: 'ישראלה' });
    expect(read(input('x', 'שם מלא', 'value="ישראלה"'))[0]!.named).toBeUndefined();
  });

  it('send a tick as Moodle expects it', () => {
    const questions = read(advanced('agree', 'אני מסכים'));
    expect(answerFields(questions, {})).toEqual([['agree', '0']]);
    expect(answerFields(questions, { agree: '1' })).toEqual([['agree', '1']]);
    // The hidden field is not sent a second time.
    const fields = (form({ extra: advanced('agree', 'x') }) as HandForm).fields;
    expect(fields.map(([name]) => name)).not.toContain('agree');
    // A plain box is not sent when unticked.
    const plain = read(statement);
    expect(answerFields(plain, {})).toEqual([]);
    expect(answerFields(plain, { submissionstatement: '1' })).toEqual([
      ['submissionstatement', '1'],
    ]);
  });

  it('keep only the links of the statement, which goes last and must be ticked', () => {
    const [, last] = read(statement + input('x', 'הערה'));
    expect(last).toMatchObject({ name: 'submissionstatement', required: true, kind: 'tick' });
    expect(
      last!
        .text!.map((p) => p.text)
        .join('')
        .trim(),
    ).toBe('העבודה שלי, לפי התקנון. כאן');
    expect(last!.text!.filter((p) => p.href)).toEqual([{ text: 'התקנון', href: `${BASE}/rules` }]);
    expect(missingAnswers([last!], {})).toEqual({ submissionstatement: 'handTickIt' });
  });

  it('know a required text, and only spaces are nothing', () => {
    const icon = '<span class="req"><i title="נדרש"></i></span>';
    const questions = read(
      input('a', 'חובה', '', icon) +
        input('b', 'רשות', 'maxlength="20"') +
        fitem('c', 'ארוך', '<textarea name="c" id="id_c" required></textarea>'),
    );
    expect(questions.map((q) => [q.kind, q.required, q.maxlength])).toEqual([
      ['text', true, undefined],
      ['text', false, 20],
      ['long', true, undefined],
    ]);
    expect(missingAnswers(questions, { a: '  ', c: ' x ' })).toEqual({ a: 'handFill' });
    expect(answerFields(questions, { c: ' x ' })).toEqual([
      ['a', ''],
      ['b', ''],
      ['c', ' x '],
    ]);
  });

  it('take Moodle help and free text with them', () => {
    const help = '<a data-content="&lt;p&gt;עזרה &amp;amp; עוד&lt;/p&gt;"></a>';
    const free =
      '<div class="row fitem"><div class="felement" data-fieldtype="static">לפני</div></div>';
    expect(read(free + input('x', 'הערה', '', help))[0]!.help).toBe('לפני עזרה & עוד');
  });

  const rules = (name: string) =>
    `<script>M.form.initFormDependencies(Y, "mform1", {"${name}":{"eq":{"1":["x"]}}});</script>`;
  it.each([
    ['a dependency', QUESTIONS + rules('aiused')],
    ['unreadable rules', `${QUESTIONS}<script>M.form.initFormDependencies(Y, x)</script>`],
    ['a date picker', select('d[day]')],
    ['a list with several answers', select('a').replace('<select', '<select multiple')],
    ['a password', input('p', 'סיסמה').replace('type="text"', 'type="password"')],
    ['a second file field', fitem('f', 'עוד קובץ', '<input type="file" name="f" id="id_f">')],
    ['an editor', fitem('e', 'טקסט', '<textarea name="e[text]" id="id_e"></textarea>')],
    ['no label', '<input type="text" name="x">'],
    ['a radio without a title', '<input type="radio" name="x" value="1">'],
    [
      'two questions in one place',
      fitem(
        'g',
        'ק',
        '<input type="checkbox" name="a" id="a"><label for="a">א</label><input type="checkbox" name="b" id="b"><label for="b">ב</label>',
      ),
    ],
    ['a disabled field', input('x', 'הערה', 'disabled')],
  ])('leads to Moodle with %s', (_, extra) => {
    expect(form({ extra })).toBe('unknown');
  });

  it('are read when Moodle has no rules between the fields', () => {
    const none = '<script>M.form.initFormDependencies(Y, "mform1", []);</script>';
    expect(read(QUESTIONS + none)).toHaveLength(2);
  });

  it('notice a change at the second reading, and keep only identical answers', () => {
    const before = read(QUESTIONS);
    const after = read(QUESTIONS + fgroup('new', 'חדש?', [['1', 'כן']]));
    expect(sameQuestions(before, read(QUESTIONS))).toBe(true);
    expect(sameQuestions(before, after)).toBe(false);
    const changed = read(QUESTIONS.replace('value="0"', 'value="2"'));
    expect(sameQuestions(before, changed)).toBe(false);
    const answers = { aiused: '0', fullname: 'ישראלה' };
    expect(keptAnswers(before, answers, after)).toEqual(answers);
    expect(keptAnswers(before, answers, changed)).toEqual({ fullname: 'ישראלה' });
  });
});

describe('sending the answers', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function sent(shown: string, now: string) {
    vi.stubGlobal('navigator', {
      locks: { request: (_: string, __: object, run: (lock: object) => unknown) => run({}) },
    });
    const posts: string[] = [];
    let uploads = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') posts.push(String(init.body));
        const page = url.includes('editsubmission') ? assignEdit({ extra: now }) : assignView();
        return new Response(page);
      }),
    );
    class Upload {
      upload = {};
      status = 200;
      responseText = '{"file":"a.pdf","id":1}';
      onload = () => {};
      open() {}
      send() {
        uploads++;
        this.onload();
      }
    }
    vi.stubGlobal('XMLHttpRequest', Upload);
    const read = form({ extra: shown }) as HandForm;
    const out = await handIn({
      baseUrl: BASE,
      cmid: HAND_CMID,
      title: TITLE,
      userId: read.userId,
      file: new File(['x'], 'a.pdf'),
      questions: read.questions,
      answers: { aiused: '0', fullname: 'ישראלה' },
      signal: new AbortController().signal,
      newlyLate: () => false,
      onStep: () => {},
      onProgress: () => {},
    });
    return { out, posts, uploads };
  }

  it('goes with exactly the fields sent before', async () => {
    const { posts } = await sent(QUESTIONS, QUESTIONS);
    const body = [...new URLSearchParams(posts[0])];
    const hidden = (form() as HandForm).fields;
    expect(posts).toHaveLength(1);
    expect(body).toEqual([...hidden, ['aiused', '0'], ['fullname', 'ישראלה']]);
  });

  it('uploads and sends nothing when the questions changed', async () => {
    const { out, posts, uploads } = await sent(
      QUESTIONS,
      QUESTIONS.replace('value="0"', 'value="2"'),
    );
    expect(out.kind).toBe('questions');
    expect(posts).toEqual([]);
    expect(uploads).toBe(0);
  });
});
