import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkFile,
  handIn,
  judgeResult,
  judgeView,
  parseForm,
  type HandForm,
} from '../../lib/moodle/handIn';
import { assignEdit, assignView, HAND_CMID } from '../e2e/mockMoodle';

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
    ['statement', { extra: '<input type="checkbox" name="submissionstatement">' }],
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
