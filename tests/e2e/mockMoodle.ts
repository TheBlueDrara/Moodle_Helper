import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../fixtures', `${name}.json`), 'utf8'));

const CAPTURED = Date.parse('2027-01-19T18:41:43Z') / 1000;

type Event = Record<string, unknown> & { id: number; timesort: number };

/** The captured timeline, moved so that its "now" is the real now. */
export function timeline(): Event[] {
  const shift = Math.floor(Date.now() / 1000) - CAPTURED;
  return fixture('timesort-60d')[0].data.events.map((e: Event) => ({
    ...e,
    timesort: e.timesort + shift,
  }));
}

export function assignment(id: number, hours: number): Event {
  const timesort = Math.floor(Date.now() / 1000) + hours * 3600;
  return { ...timeline().find((e) => e.modulename === 'assign')!, id, timesort };
}

/** The overview of course 103: one of its assignments is past due and not submitted. */
function pastDue(dueAt: number) {
  const overview = fixture('overview-assign');
  const late = overview[0].data.activities[1];
  late.cmid = 503;
  late.name = 'מטלה שעבר מועדה';
  late.items[1].contentjson = JSON.stringify({ timestamp: dueAt });
  return overview;
}

const post = (id: number, title: string) => `
  <tr class="discussion" data-region="discussion-list-item" data-discussionid="${id}">
    <th><a href="/mod/forum/discuss.php?d=${id}" title="${title}">${title}</a></th>
    <td><time id="time-created-${id}" data-timestamp="1796630400">x</time></td>
  </tr>`;

export const COURSE_CODE = 'FAKE000123';

export function certificate() {
  const dir = mkdtempSync(join(tmpdir(), 'moodle-e2e-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  const args = 'req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2';
  execFileSync(
    'openssl',
    [...args.split(' '), '-subj', '/CN=mock.colman.ac.il', '-keyout', key, '-out', cert],
    { stdio: 'ignore' },
  );
  const result = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(dir, { recursive: true });
  return result;
}

const later = new Date(Date.now() + 5 * 86_400_000);
const marathon = `מרתון לדוגמה ${later.getDate()}/${later.getMonth() + 1}/${later.getFullYear()}`;

/** The assignment that can be handed in from the extension. */
export const HAND_CMID = 600;

const stateCell = (state: string) =>
  state === 'none' ? '<td>ללא הגשה</td>' : `<td class="submissionstatus${state} cell">x</td>`;

export interface ViewPage {
  cmid?: number;
  title?: string;
  /** The state cell's class; 'none' has none, as Moodle writes a task never touched. */
  state?: string;
  /** The submitted or drafted file's name. */
  file?: string;
  /** The words of the button that opens the form; empty: there is none. */
  button?: string;
  /** Another row of the status table. */
  row?: string;
}

/** A task's page as Moodle writes it, as far as the extension reads it. */
export function assignView(page: ViewPage = {}) {
  const { cmid = HAND_CMID, title = 'מטלה להגשה', state = 'none', file = '' } = page;
  const { button = 'הוספת הגשה', row = '' } = page;
  const link = file
    ? `<tr><th>קבצים</th><td><div class="fileuploadsubmission"><a href="/pluginfile.php/55/assignsubmission_file/submission_files/8/${encodeURIComponent(file)}?forcedownload=1">${file.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a></div></td></tr>`
    : '';
  const open = button
    ? `<form method="get" action="/mod/assign/view.php"><input type="hidden" name="id" value="${cmid}"><input type="hidden" name="action" value="editsubmission"><button type="submit">${button}</button></form>`
    : '';
  return `<!DOCTYPE html><title>קורס: ${title} | Moodle</title><body id="page-mod-assign-view" class="path-mod cmid-${cmid} x"><h1>${title}</h1>${open}<div class="submissionstatustable"><table class="generaltable"><tbody>${row}<tr><th>מצב ההגשה</th>${stateCell(state)}</tr><tr><th>מצב הציון</th><td class="submissionnotgraded">x</td></tr>${link}</tbody></table></div></body>`;
}

export interface EditPage {
  cmid?: number;
  title?: string;
  /** More fields of the form, as HTML. */
  extra?: string;
  /** Without the file field. */
  noFile?: boolean;
  sesskey?: string;
  userId?: number;
  itemid?: number;
  settings?: Record<string, unknown>;
  /** The college's add-ons, which stand outside and before Moodle's form. */
  declaration?: boolean;
  originality?: boolean;
}

/** One field of a Moodle form, as Moodle 4 writes it. */
export const fitem = (name: string, label: string, field: string, more = '') =>
  `<div id="fitem_id_${name}" class="mb-3 row fitem"><div class="col-md-3 col-form-label"><label for="id_${name}">${label}</label><div class="form-label-addon">${more}</div></div><div class="col-md-9 felement">${field}</div></div>`;

/** A group of radios, as Moodle 4 writes it. `checked`: Moodle's preselected one. */
export const fgroup = (name: string, label: string, options: [string, string][], checked = '') =>
  `<div id="fgroup_id_${name}" class="mb-3 row fitem" data-groupname="${name}"><div class="col-md-3 col-form-label"><p aria-hidden="true">${label}</p></div><div class="col-md-9 felement" data-fieldtype="group"><fieldset><legend class="sr-only">${label}</legend>${options
    .map(
      ([value, text]) =>
        `<label class="form-check-inline fitem"><input type="radio" name="${name}" value="${value}"${value === checked ? ' checked' : ''}> ${text}</label>`,
    )
    .join('')}</fieldset></div></div>`;

/** The questions of the mock's college: did you use AI (Moodle preselects yes), and your name. */
export const QUESTIONS =
  fgroup(
    'aiused',
    'האם נעשה שימוש בכלי AI?',
    [
      ['1', 'כן'],
      ['0', 'לא'],
    ],
    '1',
  ) + fitem('fullname', 'שם מלא', '<input type="text" name="fullname" id="id_fullname" value="">');

const options = (words: string[], selected = -1) =>
  words
    .map((w, i) => `<option value="${i}"${i === selected ? ' selected=""' : ''}>${w}</option>`)
    .join('');

/** A list of several answers: a hidden field of the same name stands before it. */
const several = (name: string, label: string, words: string[]) =>
  fitem(
    name,
    label,
    `<input type="hidden" name="${name}" value="_qf__force_multiselect_submission"><select name="${name}[]" id="id_${name}" multiple="">${options(words)}</select>`,
  );

const area = (name: string, label: string, more = '') =>
  fitem(name, label, `<textarea name="${name}" id="id_${name}" ${more}></textarea>`);

/** The college's AI declaration, shaped as its page writes it. The words are invented. */
export function declarationForm(cmid = HAND_CMID, sesskey = 'key1') {
  const hidden = (name: string, value: string | number) =>
    `<input name="${name}" type="hidden" value="${value}">`;
  return `<div class="box py-3 boxaligncenter declaration-form"><h3>הצהרה לפני הגשת מטלה</h3><form id="mform2_mock" class="mform" method="post" action="/mod/assign/view.php?id=${cmid}&amp;amp;action=editsubmission"><div style="display: none;">${hidden('id', cmid)}${hidden('sesskey', sesskey)}${hidden('_qf__local_declaration_local_declaration_options_form', 1)}</div>${fitem('ai_assistance', 'האם השתמשת בכלי בינה מלאכותית?', `<select name="ai_assistance" id="id_ai_assistance">${options(['לא', 'כן'], 1)}</select>`)}${several('ai_purposes', 'עבור אילו מטרות?', ['אחר', 'גיבוש רעיונות', 'ניסוח'])}${area('other_use', 'שימוש אחר')}${several('ai_tools_used', 'באילו כלים?', ['אחר', 'ChatGPT', 'Claude'])}${area('other_ai_tool', 'כלי אחר')}<div class="declaration-text">I confirm that this is an example.</div>${area('studentname', 'שם', 'aria-required="true"')}<input type="submit" class="btn hidden" name="submitbutton" value="שמירה"></form></div><script>M.form.initFormDependencies(Y, "mform2_mock", {"ai_assistance":{"eq":[[["ai_purposes[]","other_use","ai_tools_used[]","other_ai_tool"]]]}});require(['local_declaration/submit_declaration'], function(amd) {amd.init(${cmid});});</script>`;
}

/** The originality tick: a box with no name. */
export const ORIGINALITY_BOX = `<div id="boxoriginalitydisclosure"><div class="originality-disclosure"><span class="disclosure"><div class="checkbox"><input type="checkbox" id="originality-checkbox"><label for="originality-checkbox">ללא סימון אי אפשר להגיש.<br>העבודה שלי.<br><br>היא תיבדק, ואני מסכים <a href="https://www.originality.co.il/termsOfUse.html" target="_blank">לתנאים</a>.</label></div></span></div><div class="core-notification" style="display: none;"><msg>x</msg><btn>x</btn></div></div><script>require(['plagiarism_originality/submissions'], function(amd) {amd.submissions();});</script>`;

export function assignEdit(page: EditPage = {}) {
  const { cmid = HAND_CMID, title = 'מטלה להגשה', sesskey = 'key1', itemid = 111 } = page;
  const hidden = (name: string, value: string | number) =>
    `<input type="hidden" name="${name}" value="${value}">`;
  const settings = {
    itemid,
    // Text, as on the real site.
    maxbytes: '1048576',
    areamaxbytes: -1,
    maxfiles: '1',
    list: [],
    client_id: 'client1',
    context: { id: 55 },
    author: 'סטודנט {לדוגמה} "x" \\',
    defaultlicense: 'unknown',
    filepicker: {
      accepted_types: ['.pdf', '.docx'],
      repositories: { 3: { id: '3', type: 'recent' }, 5: { id: 5, type: 'upload' } },
    },
    ...page.settings,
  };
  const file = page.noFile
    ? ''
    : `${hidden('files_filemanager', itemid)}<script>Y.use("core_filemanager", function() {M.form_filemanager.init(Y, ${JSON.stringify(settings)});});</script>`;
  const college =
    (page.declaration ? declarationForm(cmid, sesskey) : '') +
    (page.originality ? ORIGINALITY_BOX : '');
  return `<!DOCTYPE html><title>${title}</title><body id="page-mod-assign-editsubmission" class="cmid-${cmid}"><h1>${title}</h1>${college && `<div role="main">${college}</div>`}<form action="/mod/assign/view.php" method="post">${[
    hidden('lastmodified', 0),
    hidden('id', cmid),
    hidden('userid', page.userId ?? 7),
    hidden('action', 'savesubmission'),
    hidden('sesskey', sesskey),
    hidden('_qf__mod_assign_submission_form', 1),
    hidden('mform_isexpanded_id_submissionheader', 1),
  ].join(
    '',
  )}${file}${page.extra ?? ''}<input type="submit" name="submitbutton" value="שמירת שינויים"><input type="submit" name="cancel" value="ביטול"></form></body>`;
}

/** What the mock's assignment is like now; tests change it. */
const handState = () => ({
  view: {} as ViewPage,
  edit: {} as EditPage,
  /** What a save makes of the submission. */
  after: 'submitted',
  /** Moodle's refusal of the upload. */
  refuse: '',
  /** Delays the upload's answer until it resolves. */
  holdUpload: undefined as Promise<void> | undefined,
  /** Delays the save's answer until it resolves. */
  holdSave: undefined as Promise<void> | undefined,
  /** Delays the task's pages until it resolves. */
  holdRead: undefined as Promise<void> | undefined,
  /** The connection drops in the middle of the upload. */
  cut: false,
  /** The task's pages can't be loaded. */
  broken: false,
  /** The answer of the save is lost, and the page can't be read after it. */
  lose: false,
  /** The login ran out before the form is read the next time. */
  loggedOut: false,
  reads: [] as string[],
  uploads: 0,
  saves: [] as string[],
  /** What the declaration's web service got, and what it does with it. */
  declarations: [] as { form: string; formdata: string }[],
  declare: 'accept' as 'accept' | 'refuse' | 'drop',
  /** Uploads, declarations and saves, as they came. */
  order: [] as string[],
  uploaded: '',
  draft: 111,
});

/** Behaves like Colman's Moodle: cookie login, SSO redirect, sesskey checks and paging. */
/** A page of the course recordings list, as Moodle writes it. Invented names. */
export function videosList(
  videos: [name: string, length: string, created: string, group?: string][],
  total: number,
  pages: number,
  courseId: number,
) {
  const head = ['name', 'videogroup', 'length', 'owner', 'timecreated']
    .map((sort, i) => `<th class="header c${i + 1}"><a data-sortby="${sort}" href="#">x</a></th>`)
    .join('');
  const rows = videos.map(
    ([name, length, created, group = ''], i) =>
      `<tr><td class="cell c0"><span class="imgurl"><a href="/blocks/video/viewvideo.php?id=${i + 1}&courseid=${courseId}&type=2">x</a></span></td><td class="cell c1">${name}</td><td class="cell c2">${group}</td><td class="cell c3">${length}</td><td class="cell c4">OWNER-NAME</td><td class="cell c5">${created}</td></tr>`,
  );
  const links = Array.from(
    { length: pages },
    (_, page) => `<li><a href="?courseid=${courseId}&sortcourse=1&page=${page}">x</a></li>`,
  );
  return `<body id="page-blocks-video-videoslist"><h5 class="videoscnt">${total} סרטונים</h5><table id="videoslist_table"><thead><tr><th class="header c0"></th>${head}</tr></thead><tbody>${rows.join('')}<tr class="emptyrow"><td></td></tr></tbody></table><ul class="pagination">${links.join('')}</ul></body>`;
}

const LESSON = 'קורס לדוגמה';
const daysAgo = (days: number) => {
  const at = new Date(Date.now() - days * 86_400_000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(at.getDate())}-${two(at.getMonth() + 1)}-${at.getFullYear()}`;
};
const recording = (days: number, view: string, length: string, group?: string) =>
  [
    `${LESSON} (${daysAgo(days)}) - ${view}`,
    length,
    `${daysAgo(days)} 12:00:00`,
    group,
  ] as Parameters<typeof videosList>[0][number];

/** Course 101: two pages, one pair split over them. */
const RECORDINGS = [
  [
    recording(1, 'shared', '1:14:00'),
    recording(1, 'active', '1:14:00'),
    recording(1, 'shared', '0:03:33'),
    recording(3, 'shared', '1:20:00', 'קבוצה 2'),
  ],
  [
    recording(3, 'active', '1:20:00', 'קבוצה 2'),
    ['סרטון הדרכה בלי תאריך', '0:00:40', `${daysAgo(40)} 09:00:00`] as const,
  ],
];

export async function startMoodle() {
  const state = {
    hand: handState(),
    events: timeline(),
    sesskey: 'key1',
    calls: [] as string[],
    postReads: 0,
    /** Requests for the recordings list, as "course:page", and the most that ran at one time. */
    videoReads: [] as string[],
    videoBusy: 0,
    videoMost: 0,
    /** Requests for a video page, which is only linked to. */
    videoViews: 0,
    /** The `<video>` source on the video page; empty: the page has no video. */
    videoSrc: 'https://colmanstreaming.openapp.co.il/videos/lesson.mp4',
    /** Video pages that have no video, by their id. */
    videoBroken: [] as string[],
    /** When course 101's board and files last changed (seconds). */
    changedAt: Math.floor(Date.now() / 1000) - 3600,
    files: ['סיכום הרצאה 1'],
    /** What /mod/resource/view.php leads to, by module ID. */
    resources: {} as Record<number, { file: string; type: string; body: string }>,
    /** Course 101's folders, by module ID: what is inside, by its path. */
    folders: {} as Record<
      number,
      { name: string; broken?: boolean; files: Record<string, { type: string; body: string }> }
    >,
    /** A module with a completion setting. */
    tracked: 0,
    /** The login ran out for the files and for /my/. */
    expired: false,
    /** Delays a file until it resolves. */
    holdFile: undefined as Promise<void> | undefined,
    /** A long English name for course 102, for the screenshots. */
    longName: '',
    /** A course page without the "פניה למרצה" button. */
    noContact: false,
    /** One more post on course 101's board, by its title. */
    extraPost: '',
    /** A course whose list of items fails. */
    failState: 0,
    /** Delays the list of items until it resolves. */
    hold: undefined as Promise<void> | undefined,
  };
  // Fixed, or every load would look like a moved deadline.
  const lateDue = Math.floor(Date.now() / 1000) - 432000;
  const server = createServer(certificate(), (req, res) => {
    const url = new URL(req.url!, 'https://mock.colman.ac.il');
    const loggedIn = req.headers.cookie?.includes('MoodleSession=valid');
    const json = (value: unknown) =>
      res.setHeader('Content-Type', 'application/json').end(JSON.stringify(value));

    // The extension must never read a post: it can list every student's grade.
    if (url.pathname === '/mod/forum/discuss.php') state.postReads++;

    if (url.pathname === '/blocks/video/viewvideo.php') {
      state.videoViews++;
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      // No preload: the test counts the requests for the file itself.
      res.end(
        state.videoSrc && !state.videoBroken.includes(url.searchParams.get('id')!)
          ? `<video preload="none" controls><source src="${state.videoSrc}" type="video/mp4"></video>`
          : '<p>x</p>',
      );
    } else if (url.pathname === '/blocks/video/videoslist.php') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      const course = Number(url.searchParams.get('courseid'));
      const page = Number(url.searchParams.get('page'));
      state.videoReads.push(`${course}:${page}`);
      state.videoMost = Math.max(state.videoMost, ++state.videoBusy);
      // Long enough for a second request to overlap, if there were one.
      setTimeout(() => {
        state.videoBusy--;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (course === 101)
          res.end(
            videosList(
              RECORDINGS[page]!.map((v) => [...v]),
              6,
              2,
              101,
            ),
          );
        // Course 103's page has changed; the others have no videos.
        else if (course === 103)
          res.end('<body id="page-blocks-video-videoslist"><h5 class="videoscnt">3</h5>');
        else
          res.end(
            '<body id="page-blocks-video-videoslist"><h5 class="videoscnt">0</h5><p>x</p></body>',
          );
      }, 100);
    } else if (url.pathname === '/login') {
      res.setHeader('Set-Cookie', 'MoodleSession=valid; Path=/; Secure; HttpOnly').end('ok');
    } else if (url.pathname === '/my/') {
      if (!loggedIn || state.expired)
        return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      res.end(`<script>M.cfg = {"sesskey":"${state.sesskey}","userId":7};</script>`);
    } else if (url.pathname === '/mod/resource/view.php') {
      if (!loggedIn || state.expired)
        return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      const id = Number(url.searchParams.get('id'));
      const found = state.resources[id];
      if (!found) return res.writeHead(404).end();
      res.writeHead(303, { Location: `/pluginfile.php/${id}/mod_resource/${found.file}` }).end();
    } else if (url.pathname === '/mod/folder/view.php') {
      if (!loggedIn || state.expired)
        return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      const id = url.searchParams.get('id')!;
      const found = state.folders[Number(id)];
      if (!found || found.broken) return res.writeHead(500).end();
      const links = Object.keys(found.files).map((path) => {
        const address = path.split('/').map(encodeURIComponent).join('/');
        return `<li><a href="/pluginfile.php/${id}/mod_folder/content/1/${address}?forcedownload=1">x</a></li>`;
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(`<div id="folder_tree0" class="filemanager"><ul>${links.join('')}</ul></div>`);
    } else if (url.pathname.startsWith('/pluginfile.php/')) {
      const [, , context, component, , , ...path] = url.pathname.split('/');
      const found =
        component === 'mod_folder'
          ? state.folders[Number(context)]?.files[path.map(decodeURIComponent).join('/')]
          : state.resources[Number(context)];
      if (!loggedIn || !found) return res.writeHead(404).end();
      res.setHeader('Content-Type', found.type);
      void Promise.resolve(state.holdFile).then(() => res.end(found.body));
    } else if (url.pathname === '/course/view.php') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      if (state.noContact) return res.end('<p>x</p>');
      // Mixed quotes, as on the real site. The code is invented.
      res.end(
        `<form method=post target=_blank action="https://wwwi.colman.ac.il/yedion/login.aspx"><input type='hidden' name='WhatToDo' value='SendMailToTeacher'><input type="hidden" name="CourseCode" value="${COURSE_CODE}-${url.searchParams.get('id')}"><button class="contact-lecturer-btn">x</button></form>`,
      );
    } else if (url.pathname === '/repository/repository_ajax.php') {
      const { hand } = state;
      hand.uploads++;
      hand.order.push('upload');
      if (hand.cut) return req.socket.destroy();
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', async () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const field = (name: string) =>
          new RegExp(`name="${name}"\r\n\r\n(.*?)\r\n`).exec(body)?.[1];
        await hand.holdUpload;
        if (!loggedIn || field('sesskey') !== state.sesskey || field('repo_id') !== '5')
          return json({ error: 'sesskey' });
        if (hand.refuse) return json({ error: hand.refuse, errorcode: 'x' });
        // Moodle cleans the name, and answers with the cleaned one.
        hand.uploaded = field('title')!.replace(/["']/g, '');
        hand.draft = Number(field('itemid'));
        json({ url: 'x', id: hand.draft, file: hand.uploaded });
      });
    } else if (url.pathname === '/mod/assign/view.php' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', async () => {
        const { hand } = state;
        hand.saves.push(body);
        hand.order.push('save');
        await hand.holdSave;
        // As Moodle's page: without the originality tick nothing is saved.
        const ticked = new URLSearchParams(body).get('originality-checkbox-form') === 'true';
        if (hand.edit.originality && !ticked) return res.end('<p>x</p>');
        hand.view = { ...hand.view, state: hand.after, file: hand.uploaded, button: '' };
        // Headers first, or the browser may send the request again by itself.
        if (hand.lose) {
          res.writeHead(200);
          res.flushHeaders();
          setTimeout(() => res.destroy(), 50);
        } else res.writeHead(303, { Location: `/mod/assign/view.php?id=${HAND_CMID}` }).end();
      });
    } else if (
      url.pathname === '/mod/assign/view.php' &&
      url.searchParams.get('id') === String(HAND_CMID)
    ) {
      const { hand } = state;
      const edit = url.searchParams.get('action') === 'editsubmission';
      hand.reads.push(edit ? 'edit' : 'view');
      if (!loggedIn || hand.loggedOut)
        return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      if (hand.broken || (hand.lose && hand.saves.length)) return res.writeHead(500).end();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      void Promise.resolve(hand.holdRead).then(() =>
        res.end(
          edit
            ? assignEdit({ sesskey: state.sesskey, itemid: ++hand.draft, ...hand.edit })
            : assignView(hand.view),
        ),
      );
    } else if (url.pathname === '/mod/assign/view.php' && url.searchParams.get('id') === '501') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      res.end('<td>95.00&nbsp;/&nbsp;100.00</td>');
    } else if (url.pathname === '/mod/forum/view.php' && url.searchParams.get('id') === '900') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(
        `<body  id='page-mod-forum-view' class='x' ><table>${post(7354, 'ציון מבחן אמצע')}${post(7355, 'שינוי חדר')}${post(7356, marathon)}${state.extraPost && post(7357, state.extraPost)}</table>`,
      );
    } else if (url.pathname === '/lib/ajax/service.php') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', async () => {
        const [{ methodname, args }] = JSON.parse(body);
        state.calls.push(methodname);
        if (!loggedIn) return json(fixture('error-servicerequireslogin'));
        if (url.searchParams.get('sesskey') !== state.sesskey)
          return json(fixture('error-invalidsesskey'));
        switch (methodname) {
          case 'core_calendar_get_action_events_by_timesort': {
            const start = state.events.findIndex((e) => e.id === args.aftereventid) + 1;
            const events = state.events.slice(start, start + args.limitnum);
            const lastid = events.at(-1)?.id ?? null;
            return json([
              { error: false, data: { events, firstid: events[0]?.id ?? null, lastid } },
            ]);
          }
          case 'core_course_get_enrolled_courses_by_timeline_classification': {
            const courses = fixture('courses-inprogress');
            const second = courses[0].data.courses.find((c: { id: number }) => c.id === 102);
            if (state.longName) second.fullname = state.longName;
            return json(courses);
          }
          case 'core_message_get_unread_conversations_count':
            return json([{ error: false, data: 0 }]);
          case 'message_popup_get_unread_popup_notification_count':
            return json(
              args.useridto === 7 ? [{ error: false, data: 2 }] : fixture('error-accessdenied'),
            );
          case 'core_courseformat_get_overview_information':
            // Two courses with assignments, one that fails, and the rest empty.
            if (args.courseid === 104) return json(fixture('error-accessdenied'));
            if (args.modname === 'forum' && args.courseid === 101) {
              const forum = { name: 'הודעות', cmid: 900, items: [] };
              return json([{ error: false, data: { activities: [forum] } }]);
            }
            if (args.modname === 'assign' && args.courseid === 101)
              return json(fixture('overview-assign'));
            if (args.modname === 'assign' && args.courseid === 103) return json(pastDue(lateDue));
            return json([{ error: false, data: { activities: [] } }]);
          case 'core_course_get_updates_since': {
            const changed = args.courseid === 101 && args.since < state.changedAt;
            const instance = (id: number, update: object) => ({
              contextlevel: 'module',
              id,
              updates: [update],
            });
            const instances = changed
              ? [
                  instance(900, { name: 'discussions', itemids: [7354] }),
                  // The user's own submission: not news.
                  instance(501, { name: 'submissions', itemids: [1] }),
                  ...state.files.map((_, i) => instance(950 + i, { name: 'contentfiles' })),
                ]
              : [];
            return json([{ error: false, data: { instances, warnings: [] } }]);
          }
          case 'core_courseformat_get_state': {
            await state.hold;
            if (args.courseid === state.failState) return json(fixture('error-accessdenied'));
            const module = (id: number, name: string, type: string, sectionid = '1') => ({
              id: String(id),
              name,
              url: `https://${req.headers.host}/mod/${type}/view.php?id=${id}`,
              module: type,
              sectionid,
              uservisible: true,
            });
            let cm: object[] = [];
            if (args.courseid === 101) {
              cm = [
                module(900, 'הודעות', 'forum'),
                ...state.files.map((name, i) => ({
                  ...module(950 + i, name, 'resource'),
                  ...(state.tracked === 950 + i && { completionstate: 0 }),
                })),
                ...Object.entries(state.folders).map(([id, f]) =>
                  module(Number(id), f.name, 'folder', '2'),
                ),
                module(970, 'תווית עם המטלה', 'label'),
                { ...module(971, 'פתרון המטלה', 'resource', '2'), url: null, uservisible: false },
              ];
            } else if (args.courseid === 102) {
              cm = [module(980, 'הנחיות למטלה 1', 'page', '2')];
            }
            const section = [
              { id: '1', title: 'כללי' },
              { id: '2', title: 'שבוע 1' },
            ];
            return json([{ error: false, data: JSON.stringify({ section, cm }) }]);
          }
          case 'core_form_dynamic_form': {
            const { hand } = state;
            hand.declarations.push(args);
            hand.order.push('declare');
            if (hand.declare === 'drop') return req.socket.destroy();
            const data =
              hand.declare === 'accept'
                ? { submitted: true, data: '{}' }
                : {
                    submitted: false,
                    html: '<form><div class="invalid-feedback"> </div><div class="invalid-feedback">חסר <b>שם</b></div></form>',
                  };
            return json([{ error: false, data }]);
          }
          default:
            return json(fixture('error-servicenotavailable'));
        }
      });
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    state,
    url: `https://mock.colman.ac.il:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

export const VIDEO_SIZE = 3_000_000;

/** The college's video server: it answers only requests that come from Moodle's page. */
export async function startVideos() {
  const state = {
    requests: [] as { path: string; referer?: string; origin?: string }[],
    /** Answers late, and sends the file over a few seconds. */
    slow: false,
    /** The connection drops before any answer. */
    cut: false,
    /** The file that is served, in parts when asked; without one, empty bytes. */
    file: undefined as Buffer | undefined,
    /** Holds back each part of it, in ms. */
    delay: 0,
    /** Bytes of it that were sent. */
    sent: 0,
  };
  const server = createServer(certificate(), (req, res) => {
    const { referer, origin } = req.headers;
    state.requests.push({ path: req.url!, referer, origin });
    if (state.cut) return req.socket.destroy();
    if (!referer?.startsWith('https://mock.colman.ac.il')) return res.writeHead(403).end('no');
    const file = state.file;
    if (file) {
      const [, from, to] = /^bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
      const start = Number(from ?? 0);
      const end = to ? Math.min(Number(to), file.length - 1) : file.length - 1;
      const part = file.subarray(start, end + 1);
      setTimeout(() => {
        state.sent += part.length;
        res
          .writeHead(from ? 206 : 200, {
            'Content-Type': 'video/mp4',
            'Content-Length': part.length,
            ...(from && { 'Content-Range': `bytes ${start}-${end}/${file.length}` }),
          })
          .end(part);
      }, state.delay);
      return;
    }
    const headers = { 'Content-Type': 'video/mp4', 'Content-Length': VIDEO_SIZE };
    if (!state.slow) return res.writeHead(200, headers).end(Buffer.alloc(VIDEO_SIZE));
    setTimeout(() => {
      res.writeHead(200, headers).flushHeaders();
      let sent = 0;
      const timer = setInterval(() => {
        res.write(Buffer.alloc(VIDEO_SIZE / 30));
        if (++sent < 30) return;
        clearInterval(timer);
        res.end();
      }, 100);
      res.on('close', () => clearInterval(timer));
    }, 2000);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    state,
    port: (server.address() as AddressInfo).port,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
