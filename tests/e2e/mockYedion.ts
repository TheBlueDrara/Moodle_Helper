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

export async function startYedion() {
  /** The button argument of every POST. */
  const posts: string[] = [];
  const server = createServer(certificate(), (req, res) => {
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
    } else if (req.url!.toLowerCase() === '/yedion/fireflyweb.aspx') {
      res.end(yedionPage({ script: SITE_SCRIPT }));
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    posts,
    port: (server.address() as AddressInfo).port,
    // Other letter case than the usual address: the login may lead to one.
    url: 'https://wwwi.colman.ac.il/yedion/FireflyWeb.aspx',
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
