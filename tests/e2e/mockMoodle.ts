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

/** Behaves like Colman's Moodle: cookie login, SSO redirect, sesskey checks and paging. */
export async function startMoodle() {
  const state = {
    events: timeline(),
    sesskey: 'key1',
    calls: [] as string[],
    postReads: 0,
    /** When course 101's board and files last changed (seconds). */
    changedAt: Math.floor(Date.now() / 1000) - 3600,
    files: ['סיכום הרצאה 1'],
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

    if (url.pathname === '/login') {
      res.setHeader('Set-Cookie', 'MoodleSession=valid; Path=/; Secure; HttpOnly').end('ok');
    } else if (url.pathname === '/my/') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      res.end(`<script>M.cfg = {"sesskey":"${state.sesskey}","userId":7};</script>`);
    } else if (url.pathname === '/course/view.php') {
      if (!loggedIn) return res.writeHead(303, { Location: 'https://sso.test/login' }).end();
      if (state.noContact) return res.end('<p>x</p>');
      // Mixed quotes, as on the real site. The code is invented.
      res.end(
        `<form method=post target=_blank action="https://wwwi.colman.ac.il/yedion/login.aspx"><input type='hidden' name='WhatToDo' value='SendMailToTeacher'><input type="hidden" name="CourseCode" value="${COURSE_CODE}-${url.searchParams.get('id')}"><button class="contact-lecturer-btn">x</button></form>`,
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
                ...state.files.map((name, i) => module(950 + i, name, 'resource')),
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
