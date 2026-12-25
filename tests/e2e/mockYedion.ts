import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { gradesForm, gradesPage, semestersPage, yedionPage } from '../fixtures/yedionPage';
import { certificate } from './mockMoodle';

/** A copy of how the real site submits its form when a file button is clicked. */
const SITE_SCRIPT = `<script>
document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-progname]');
  if (!button) return;
  if (button.dataset.confirm === 'true' && !confirm('?')) return;
  const form = button.closest('form');
  form.PRGNAME.value = button.dataset.progname;
  form.ARGUMENTS.value = button.dataset.arguments;
  form.target = button.dataset.target === '_blank' ? '_blank' : '';
  form.submit();
});
</script>`;

const pad = (n: number) => String(n).padStart(2, '0');
const col = (cells: string[]) => cells.map((c) => `<div class="col">${c}</div>`).join('');

/** dd/mm/yyyy, this many days from now. */
function day(ahead: number) {
  const d = new Date(Date.now() + ahead * 86_400_000);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/**
 * The home page's lessons, today's dates shifted so they are always ahead. Like the real site, it
 * loads with an empty table and fills it in a second later.
 */
const homePage = () => {
  const rows = [
    ['תאריך ושעה', 'כותרת', 'כיתה'],
    [`${day(1)} 10:00 - 12:00`, 'מבוא לדוגמאות גב` פלונית', '305ב בניין ב'],
    [`${day(3)} 14:00 - 16:00`, 'ניתוח בדיות מר אלמוני', 'כיתה ורטואלית'],
  ].map((row) => `<div class="row">${col(row)}</div>`);
  return `<meta charset="utf-8"><div class="Table TimeTable_tbl"></div><script>
setTimeout(() => {
  document.querySelector('.TimeTable_tbl').innerHTML = ${JSON.stringify(rows.join(''))};
}, 1000);
</script>`;
};

const EXAMS = 'תוכנית בחינות והגשות';

const examsPage = (
  { room, ahead, later }: { room: string; ahead: number; later: number },
  headers = ['מועד', 'שם קורס', 'סוג מקצוע', 'תאריך', 'שעת התחלה', 'חדר בחינה'],
) => `<meta charset="utf-8"><h2>${EXAMS}</h2><div class="Table">
<div class="Th row">${col(headers)}</div>
${[
  ['א`', 'ניתוח בדיות', 'מבחן סופי', day(-20), '09:00', '101'],
  ['א`', 'מבוא לדוגמאות', 'מבחן סופי', day(ahead), '16:00', room],
  ['ב`', 'מבוא לדוגמאות', 'מבחן סופי', day(later), '', 'טרם נקבע'],
]
  .map((row) => `<div class="Father Tr row">${col(row)}</div>`)
  .join('')}</div>`;

const HEADING = 'הצגת מחברות - בחינה';

const LIST = 'רשימת מערכת שעות';

const GRADES = 'רשימת ציונים';

/** On every page of the real site, hidden in its menu. */
const MENU = `<form method="post" action="/yedion/fireflyweb.aspx" hidden>
<button name="go" value="menu">${HEADING}</button>
<button name="go" value="exams">${EXAMS}</button>
<button name="go" value="semesters">${LIST}</button>
<button name="go" value="grades">${GRADES}</button></form>`;

/** The timetable list before "run": the present semester is chosen. */
const semestersForm = () => `<meta charset="utf-8"><body dir="rtl"><h2>${LIST}</h2>${MENU}
<form method="post" action="/yedion/fireflyweb.aspx">
<select id="R1C2" name="R1C2" style="display:none"><option value="1" selected>1</option>
<option value="2">2</option><option value="3">3</option><option value="0">שנתי</option></select>
<button name="go" value="semesters-run">ביצוע</button></form>`;

/** The exam plan before "run": no table, its choices already made, and the menu's text twice. */
const examsForm = () => `<meta charset="utf-8"><body dir="rtl"><h2>${EXAMS}</h2>${MENU}
<form method="post" action="/yedion/fireflyweb.aspx"><button name="go" value="exams">${EXAMS}</button>
<select name="year"><option value="2027" selected>2027</option><option value="2026">2026</option></select>
<select name="term"><option value="1" selected>א</option><option value="2">ב</option></select>
<button name="go" value="exams-run">ביצוע</button></form>`;

const gradesStart = () => `<meta charset="utf-8"><body dir="rtl">${MENU}
<form method="post" action="/yedion/fireflyweb.aspx">${gradesForm()}</form>`;

const startPage = () => `<meta charset="utf-8"><body dir="rtl"><h2>דף הבית</h2>${MENU}`;

/** The tests page before "run": a heading and no table. */
const runPage = () => `<meta charset="utf-8"><body dir="rtl"><h2>${HEADING}</h2>${MENU}
<form method="post" action="/yedion/fireflyweb.aspx"><button name="go" value="run">ביצוע</button></form>`;

/** Another site's in real life: here it is only a page with nothing to press. */
const loginPage = `<meta charset="utf-8"><body dir="rtl"><h2>כניסה</h2><a href="/yedion/login.aspx">כניסה</a>`;

/** What the college's form already holds, all invented. */
export const newContact = () => ({
  /** Already in the message box. */
  text: '',
  lecturer: 'ד"ר פלונית לדוגמה',
  email: 'student@example.com',
  phones: ['', '050-0000000'],
  /** How long the editor takes to be ready, in ms. */
  delay: 500,
});

/**
 * The college's form: its fields, a stand-in for TinyMCE in the page's own world, and a "ביצוע" that
 * is a plain button, sent by the site's own script.
 */
const contactPage = (
  form: ReturnType<typeof newContact>,
) => `<meta charset="utf-8"><body dir="rtl"><h2>פניה למרצה</h2>
<form id="contact" method="post" action="/yedion/send">
<input type="hidden" name="CourseCode" value="hidden-on-form">
<select id="R1C6" name="R1C6">${form.lecturer ? `<option value="1" selected>${form.lecturer}</option>` : ''}</select>
<input id="R1C1" name="R1C1" value="${form.phones[0]}">
<input id="R1C2" name="R1C2" value="${form.phones[1]}">
<input id="R1C3" name="R1C3" value="${form.email}">
<div><textarea id="R1C4" class="_must" name="R1C4" style="display:none"></textarea>
<div id="editor" contenteditable="true" style="border:1px solid #888;min-height:8em;padding:8px"></div></div>
<button type="button">ביצוע</button></form>
${MENU}
<script>
const box = document.getElementById('R1C4');
const editor = document.getElementById('editor');
editor.textContent = ${JSON.stringify(form.text)};
document.querySelector('#contact button').addEventListener('click', () => document.getElementById('contact').submit());
setTimeout(() => {
  window.tinymce = { get: (id) => id === 'R1C4' ? {
    initialized: true,
    getContent: (o) => o ? editor.innerText : editor.innerHTML,
    setContent: (html) => (editor.innerHTML = html),
    save: () => (box.value = editor.innerHTML),
  } : null };
}, ${form.delay});
</script>`;

export async function startYedion() {
  /** The fields of every press on "פניה למרצה". */
  const contacts: Record<string, string>[] = [];
  /** The fields of every submission of the college's form: only "שליחה" may cause one. */
  const sent: Record<string, string>[] = [];
  /** What the next contact form holds. */
  const form = newContact();
  /** `plan`: every choice the exam plan was run with. */
  const state = {
    loggedOut: false,
    room: 'טרם נקבע',
    /** Days from now to the two exams ahead. */
    ahead: 12,
    later: 40,
    brokenExams: false,
    plan: [] as string[],
    /** The semester choice of every run of the timetable list. */
    semesters: [] as string[],
    /** The year and semester of every run of the grades list. */
    grades: [] as string[],
  };
  /** The button argument of every POST. */
  const posts: string[] = [];
  /** Every request, of any kind. */
  const requests: string[] = [];
  const server = createServer(certificate(), (req, res) => {
    requests.push(req.url!);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        if (req.url === '/yedion/login.aspx') {
          contacts.push(Object.fromEntries(new URLSearchParams(body)));
          // Like the real site, by way of the college's login server: the policy must let that pass.
          return res.writeHead(303, { Location: 'https://is.colman.ac.il/nidp' }).end();
        }
        if (req.url === '/yedion/send') {
          sent.push(Object.fromEntries(new URLSearchParams(body)));
          return res.end('<meta charset="utf-8"><p>תשובת האתר</p>');
        }
        const fields = new URLSearchParams(body);
        const go = fields.get('go');
        if (go === 'menu') return res.end(runPage());
        if (go === 'run') return res.end(yedionPage({ script: SITE_SCRIPT }));
        if (go === 'exams') return res.end(examsForm());
        if (go === 'exams-run') {
          state.plan.push(`${fields.get('year')} ${fields.get('term')}`);
          return res.end(examsPage(state, state.brokenExams ? ['אחר'] : undefined));
        }
        if (go === 'semesters') return res.end(semestersForm());
        if (go === 'semesters-run') {
          state.semesters.push(fields.get('R1C2')!);
          return res.end(semestersPage());
        }
        if (go === 'grades') return res.end(gradesStart());
        if (go === 'grades-run') {
          state.grades.push(`${fields.get('R1C1')} ${fields.get('R1C2')}`);
          return res.end(gradesPage());
        }
        const argument = fields.get('ARGUMENTS')!.split(',')[0]!;
        posts.push(argument);
        // A file, so the page it was pressed on stays.
        const name = argument.startsWith('solution') ? 'solution.pdf' : 'notebook.pdf';
        res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
        res.end('file');
      });
    } else if (req.url!.endsWith('?probe')) {
      res.end(`<script>document.title = window.open('about:blank') ? 'open' : 'blocked'</script>`);
    } else if (req.url === '/nidp') {
      // The real address stays on fireflyweb.aspx.
      const Location = 'https://wwwi.colman.ac.il/yedion/fireflyweb.aspx?form';
      res.writeHead(303, { Location }).end();
    } else if (req.url === '/yedion/fireflyweb.aspx?form') {
      res.end(state.loggedOut ? loginPage : contactPage(form));
    } else if (req.url === '/yedion/login.aspx') {
      res.end(state.loggedOut ? loginPage : startPage());
    } else if (req.url === '/yedion/home') {
      res.end(homePage());
    } else if (req.url === '/yedion/exams') {
      res.end(examsPage(state));
    } else if (req.url!.toLowerCase() === '/yedion/fireflyweb.aspx') {
      res.end(yedionPage({ script: SITE_SCRIPT }));
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    contacts,
    sent,
    form,
    state,
    posts,
    requests,
    port: (server.address() as AddressInfo).port,
    // Other letter case than the usual address: the login may lead to one.
    url: 'https://wwwi.colman.ac.il/yedion/FireflyWeb.aspx',
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
