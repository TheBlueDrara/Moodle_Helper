import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { yedionPage } from '../fixtures/yedionPage';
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

/** The home page's lessons, today's dates shifted so they are always ahead. */
const homePage = () =>
  `<meta charset="utf-8"><div class="Table TimeTable_tbl">${[
    ['תאריך ושעה', 'כותרת', 'כיתה'],
    [`${day(1)} 10:00 - 12:00`, 'מבוא לדוגמאות גב` פלונית', '305ב בניין ב'],
    [`${day(3)} 14:00 - 16:00`, 'ניתוח בדיות מר אלמוני', 'כיתה ורטואלית'],
  ]
    .map((row) => `<div class="row">${col(row)}</div>`)
    .join('')}</div>`;

const examsPage = () => `<meta charset="utf-8"><h2>תוכנית בחינות והגשות</h2><div class="Table">
<div class="Th row">${col(['מועד', 'שם קורס', 'סוג מקצוע', 'תאריך', 'שעת התחלה', 'חדר בחינה'])}</div>
${[
  ['א`', 'ניתוח בדיות', 'מבחן סופי', day(-20), '09:00', '101'],
  ['א`', 'מבוא לדוגמאות', 'מבחן סופי', day(12), '16:00', 'טרם נקבע'],
  ['ב`', 'מבוא לדוגמאות', 'מבחן סופי', day(40), '', 'טרם נקבע'],
]
  .map((row) => `<div class="Father Tr row">${col(row)}</div>`)
  .join('')}</div>`;

export async function startYedion() {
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
        const argument = new URLSearchParams(body).get('ARGUMENTS')!.split(',')[0]!;
        posts.push(argument);
        if (argument.startsWith('solution')) {
          res.setHeader('Content-Disposition', 'attachment; filename="solution.pdf"');
          res.end('file');
        } else res.end('<title>notebook</title>');
      });
    } else if (req.url!.endsWith('?probe')) {
      res.end(`<script>document.title = window.open('about:blank') ? 'open' : 'blocked'</script>`);
    } else if (req.url === '/yedion/home') {
      res.end(homePage());
    } else if (req.url === '/yedion/exams') {
      res.end(examsPage());
    } else if (req.url!.toLowerCase() === '/yedion/fireflyweb.aspx') {
      res.end(yedionPage({ script: SITE_SCRIPT }));
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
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
