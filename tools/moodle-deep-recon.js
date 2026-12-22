// Deep recon script for Moodle: courses, activity types, overview columns, account calls and the
// structure of the main pages. It downloads moodle-recon-deep-<time>.json (git-ignored).
//
// How to use: log in, open https://moodle.colman.ac.il/my/, paste this whole script into the
// DevTools console and press Enter. It first reads data only (AJAX), then lists how many pages it
// wants to open and asks. Cancel saves the AJAX part only. It takes about 2 minutes.
//
// Opens: course pages, zoom and video lists, a few activity pages (assign, quiz, forum, folder,
// page, questionnaire, zoom) and the main account pages, also of older years. These are ordinary
// visits, so "recently viewed" will change. An activity is opened only if it has no completion
// tracking. Nothing is submitted.
// Never opens: files, links, lti, scorm, h5p, discussions, attempts, participants, profiles of
// other users, security keys, logout, or any address with a sesskey.
//
// Not saved: grades, message or post text, notification text, table cells, field values, emails,
// the sesskey, user names, course names and activity names (courses are "course 1", "course 2"…).
// Saved: field names, types, counts, column headers, menu labels, activity types and ids. Look
// through the file before you share it.
//
// To stop: type  stopRecon = true  in the console. It also stops by itself on a logout, a block or
// 3 failures in a row, and always saves what it has.
(async () => {
  const { wwwroot: base, sesskey, userId } = M.cfg;
  const now = Math.floor(Date.now() / 1000);
  const DAY = 86400;
  const out = { ranAt: new Date().toISOString(), api: {}, courses: [], pages: {} };
  window.stopRecon = false;
  console.log('To stop, type:  stopRecon = true');

  class Stop extends Error {}
  const stop = (reason) => {
    throw new Stop(reason);
  };
  let failures = 0;
  const failed = () => {
    if (++failures >= 3) stop('3 failures in a row');
  };
  async function request(url, delay, options) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (window.stopRecon) stop('stopped by user');
    const res = await fetch(url, {
      ...options,
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 429) stop('HTTP status 429');
    return res;
  }

  async function call(methodname, args) {
    let result;
    try {
      const r = await request(
        `${base}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}&nosessionupdate=true`,
        300,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([{ index: 0, methodname, args }]),
        },
      );
      if (r.type === 'opaqueredirect') stop('logged out');
      if (r.status === 403) stop('HTTP status 403');
      [result] = await r.json();
    } catch (e) {
      if (e instanceof Stop) throw e;
      failed();
      return { error: 'request failed' };
    }
    failures = 0;
    if (!result.error) return { data: result.data };
    const error = result.exception?.errorcode ?? 'unknown';
    if (error === 'servicerequireslogin' || error === 'invalidsesskey') stop('logged out');
    return { error };
  }

  // Keeps the structure of a response and drops its values.
  function shape(value, depth = 0) {
    if (value === null) return 'null';
    if (Array.isArray(value))
      return { count: value.length, item: value.length ? shape(value[0], depth + 1) : null };
    if (typeof value !== 'object') return typeof value;
    if (depth > 6) return 'object';
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v, depth + 1)]));
  }

  const all = (selector, root) => [...root.querySelectorAll(selector)];
  const unique = (list) => [...new Set(list.filter(Boolean))];
  const attr = (el, name) => el.getAttribute(name) ?? '';
  const mask = (s) => String(s ?? '').replace(/\d{5,}/g, '#####');
  const squash = (s) => mask(s).replace(/\s+/g, ' ').trim();
  const parseHtml = (html) => new DOMParser().parseFromString(html, 'text/html'); // inert
  const json = (text) => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  };

  // Course, section and activity names. A saved text that holds one of them is dropped.
  const names = new Set();
  const addName = (s) => {
    const name = squash(parseHtml(s ?? '').body.textContent);
    if (name) names.add(name);
  };
  const clean = (s) => {
    const text = squash(s);
    const named = [...names].some((n) => text === n || (n.length >= 4 && text.includes(n)));
    return named ? '' : text.slice(0, 80);
  };

  const DATE = String.raw`\d{1,2}(?<sep>[/.-])\d{1,2}\k<sep>(\d{4}|\d{2})`;
  const TIME = String.raw`\d{1,2}:\d{2}(:\d{2})?`;
  const KINDS = [
    ['percent', /^-?\d+(\.\d+)?\s*%$/],
    ['number', /^-?\d[\d,]*(\.\d+)?$/],
    ['date', new RegExp(`^${DATE}$`)],
    ['time', new RegExp(`^${TIME}$`)],
    ['datetime', new RegExp(`^${DATE}\\s*,?\\s*${TIME}$`)],
    ['timerange', new RegExp(`^(${DATE}\\s*,?\\s*)?${TIME}\\s*[-–]\\s*${TIME}$`)],
  ];
  function kind(value) {
    const text = value.trim();
    if (!text || text === '-') return 'empty';
    return KINDS.find(([, re]) => re.test(text))?.[0] ?? 'text';
  }

  // Columns of one overview table. Only kinds and generic status labels, never values.
  function columns(data) {
    const byKey = {};
    for (const activity of data.activities ?? [])
      for (const item of activity.items ?? []) {
        const column = (byKey[item.key] ??= { types: new Set(), kinds: new Set(), filled: 0 });
        column.types.add(item.contenttype);
        const content = json(item.contentjson);
        let value = content?.content ?? content?.value;
        if (value === undefined && content && item.contenttype !== 'basic') value = content;
        let text = '';
        if (value === null || typeof value !== 'object')
          text = parseHtml(String(value ?? '')).body.textContent.replace(/\s+/g, ' ').trim();
        const found = value !== null && typeof value === 'object' ? 'object' : kind(text);
        column.kinds.add(found);
        if (found !== 'empty') column.filled++;
        if (/status/i.test(item.key) && item.contenttype === 'basic') {
          column.texts ??= new Set();
          if (text.length <= 40 && !/\p{Nd}/u.test(text) && column.texts.size < 10)
            if (clean(text)) column.texts.add(clean(text));
        }
      }
    const total = data.activities?.length ?? 0;
    return Object.fromEntries(
      Object.entries(byKey).map(([key, c]) => [
        key,
        {
          contenttypes: [...c.types],
          kinds: [...c.kinds],
          empty: total - c.filled,
          texts: c.texts && [...c.texts],
        },
      ]),
    );
  }

  // The completion data of an activity: undefined if it has none, null if it can't be read.
  function completionOf(activity) {
    const item = activity.items?.find((i) => i.key === 'completion');
    return item ? (json(item.contentjson) ?? null) : undefined;
  }

  // Path without values. File paths hold file names, so they are cut.
  const pathOf = (u) => mask(u.pathname.replace(/(pluginfile\.php).*/, '$1'));

  function describe(html, pageUrl) {
    const doc = parseHtml(html);
    const components = unique(
      [
        ...html.matchAll(
          /["'(]((?:block|local|mod|theme|tool|format|filter|report|availability|atto|tiny|media|repository)_[a-z0-9_]+)\//g,
        ),
      ].map((m) => m[1]),
    );
    const bodyId = doc.body.id;
    const bodyClasses = [...doc.body.classList].filter((c) =>
      /^(path|pagelayout|format)-/.test(c),
    );
    const blocks = all('[data-block]', doc).map((b) => b.dataset.block);
    // Course index, headers and drawers hold names and messages.
    for (const el of all(
      '#courseindex, [data-region="courseindex"], .courseindex, #page-header, #page-navbar, .breadcrumb, [data-region="message-drawer"], .popover-region, script, style',
      doc,
    ))
      el.remove();
    // Without a main region everything counts as content, so no link label is saved.
    const main = doc.querySelector('#region-main') ?? doc.querySelector('[role="main"]') ?? doc.body;

    const links = new Map();
    const mainLinks = new Map();
    for (const a of all('a[href]', doc)) {
      let u;
      try {
        u = new URL(attr(a, 'href'), pageUrl);
      } catch {
        continue;
      }
      if (!u.protocol.startsWith('http') || attr(a, 'href').startsWith('#')) continue;
      const params = unique([...u.searchParams.keys()]).map(mask);
      const path = (u.origin === location.origin ? '' : u.origin) + pathOf(u);
      const key = `${path} ${params}`;
      if (main.contains(a)) {
        const link = mainLinks.get(key) ?? { path, params, count: 0 };
        mainLinks.set(key, link);
        link.count++;
        continue;
      }
      const link = links.get(key) ?? { path, params, label: '' };
      links.set(key, link);
      // These addresses lead to a person, a course, an activity, an event or a file.
      const personal =
        /\/(user|mod|pluginfile\.php)(\/|$)|\/course\/(view|section)\.php/.test(u.pathname) ||
        (/\/(calendar|message|blog)\//.test(u.pathname) &&
          (u.hash || params.some((p) => /^(id|time|course|entryid|userid)$/.test(p))));
      if (!personal) link.label ||= clean(a.textContent);
    }

    const forms = all('form', doc).map((form) => ({
      // getAttribute: an input called "action" or "method" hides the form property of that name.
      action: pathOf(new URL(attr(form, 'action') || pageUrl, pageUrl)),
      method: attr(form, 'method') || 'get',
      fields: all('input, select, textarea, button', form).map((f) => {
        const copy = f.labels?.[0]?.closest('td') ? null : f.labels?.[0]?.cloneNode(true);
        for (const control of copy ? all('input, select, textarea, button', copy) : [])
          control.remove();
        return {
          name: mask(attr(f, 'name')),
          type: f.type,
          label: copy ? clean(copy.textContent) : undefined,
        };
      }),
    }));

    const tables = all('table', doc)
      .filter((table) => !table.querySelector('table'))
      .map((table) => {
        let cells = all('thead th, thead td, th[scope="col"]', table);
        if (!cells.length) {
          const first = [...(table.rows[0]?.cells ?? [])];
          if (first.every((c) => c.tagName === 'TH')) cells = first;
        }
        const body = [...table.rows].filter(
          (row) =>
            !row.closest('thead, tfoot') && ![...row.cells].every((c) => c.tagName === 'TH'),
        );
        const kinds = [];
        for (const row of body.slice(0, 10))
          [...row.cells].forEach((cell, i) =>
            (kinds[i] ??= new Set()).add(kind(cell.textContent)),
          );
        return {
          headers: cells.map((c) => clean(c.textContent)),
          rows: body.length,
          columnKinds: Array.from(kinds, (set) => [...(set ?? [])]),
        };
      });

    return {
      bodyId,
      bodyClasses,
      blocks,
      components,
      tabs: unique(all('.secondary-navigation a', doc).map((a) => clean(a.textContent))),
      buttons: unique(
        all('button, .btn:not(input)', doc)
          .filter((b) => !b.closest('td') && !b.matches('#user-menu-toggle, .usermenu .btn'))
          .map((b) => clean(b.textContent))
          .filter((t) => t.length <= 30 && !/\p{Nd}/u.test(t)),
      ),
      forms,
      tables,
      links: [...links.values()],
      mainLinks: [...mainLinks.values()],
      iframes: unique(
        all('iframe[src]', doc).map((f) => {
          const u = new URL(attr(f, 'src'), pageUrl);
          return u.protocol.startsWith('http') ? u.origin + pathOf(u) : '';
        }),
      ),
      regions: unique(all('[data-region]', main).map((el) => el.dataset.region)).slice(0, 40),
    };
  }

  async function page({ path, probe, year }) {
    // Older years live next to this one, so they start at the origin and not at wwwroot.
    const address = year ? location.origin + path : base + path;
    let res, html;
    try {
      res = await request(address, 1000);
      if (res.type !== 'opaqueredirect') html = await res.text();
      // Moodle's own "no permission" page is an answer. Any other 403 is a block.
      if (res.status === 403 && !html.includes('"sesskey":')) stop('HTTP status 403');
    } catch (e) {
      if (e instanceof Stop) throw e;
      out.pages[path] = { error: 'request failed' };
      return failed();
    }
    if (res.type === 'opaqueredirect') {
      out.pages[path] = { redirect: true };
      if (probe) return;
      // The target of a redirect is hidden. A session check tells a logout from an inner redirect.
      if ((await call('core_session_time_remaining', {})).error) stop('logged out');
      return;
    }
    if (year) {
      out.pages[path] = {
        status: res.status,
        loggedIn: Number(html.match(/"userId":\s*"?(\d+)/)?.[1]) > 0,
        wwwroot: html.match(/"wwwroot":"([^"]*)"/)?.[1].replaceAll('\\/', '/'),
      };
    } else out.pages[path] = { status: res.status, ...describe(html, address) };
    if (res.status >= 500) failed();
    else failures = 0;
  }

  async function run() {
    console.log('Courses…');
    const enrolled = await call('core_course_get_enrolled_courses_by_timeline_classification', {
      classification: 'all',
      limit: 0,
      offset: 0,
      sort: 'fullname',
    });
    if (enrolled.error) stop(`course list: ${enrolled.error}`);
    const list = enrolled.data.courses;
    for (const c of list) [c.fullname, c.shortname].forEach(addName);

    const candidates = {}; // activity type -> activities that are safe to open
    for (const [i, { id }] of list.entries()) {
      console.log(`Courses ${i + 1}/${list.length}`);
      const info = { ref: `course ${i + 1}`, id };
      out.courses.push(info);
      const cmTypes = new Map();
      const state = await call('core_courseformat_get_state', { courseid: id });
      if (state.error) info.stateError = state.error;
      else {
        const parsed = JSON.parse(state.data);
        const cms = parsed.cm ?? [];
        out.stateShape ??= shape(parsed);
        for (const s of parsed.section ?? []) [s.title, s.rawtitle].forEach(addName);
        for (const cm of cms) addName(cm.name);
        info.sections = parsed.section?.length;
        info.modules = {};
        info.notVisible = cms.filter((cm) => !cm.uservisible).length;
        for (const cm of cms) {
          cmTypes.set(String(cm.id), cm.module);
          info.modules[cm.module] = (info.modules[cm.module] ?? 0) + 1;
        }
        info.overview = {};
        for (const modname of Object.keys(info.modules).filter((m) => m !== 'label')) {
          const { data, error } = await call('core_courseformat_get_overview_information', {
            courseid: id,
            modname,
          });
          if (error) {
            info.overview[modname] = { error };
            continue;
          }
          for (const a of data.activities ?? []) addName(a.name);
          const completions = (data.activities ?? []).map(completionOf);
          info.overview[modname] = {
            headers: (data.headers ?? []).map((h) => ({ name: clean(h.name), key: h.key })),
            activities: completions.length,
            columns: columns(data),
            tracked: completions.filter((c) => c?.hascompletion).length,
            rules: unique(completions.flatMap((c) => c?.details?.map((d) => d.rulename) ?? [])),
          };
          for (const cm of cms) {
            if (cm.module !== modname || !cm.uservisible) continue;
            const activity = data.activities?.find((a) => String(a.cmid) === String(cm.id));
            if (!activity) continue;
            const completion = completionOf(activity);
            if (completion !== undefined && completion?.hascompletion !== false) continue;
            const status = activity.items?.filter((x) => /status/i.test(x.key));
            (candidates[modname] ??= []).push({
              id: Number(cm.id),
              differs: JSON.stringify([status?.map((x) => x.contentjson), completion]),
            });
          }
        }
      }

      const updates = await call('core_course_get_updates_since', {
        courseid: id,
        since: now - 30 * DAY,
      });
      if (updates.error) info.updates = { error: updates.error };
      else {
        out.updatesShape ??= shape(updates.data);
        const changed = {};
        const instances = updates.data.instances ?? [];
        for (const x of instances.filter((x) => x.contextlevel === 'module')) {
          const type = cmTypes.get(String(x.id)) ?? 'unknown';
          changed[type] = (changed[type] ?? 0) + 1;
        }
        info.updates = {
          changed,
          areas: unique(instances.flatMap((x) => x.updates?.map((u) => u.name) ?? [])),
        };
      }
    }

    console.log('Account calls…');
    const today = new Date();
    const date = { year: today.getFullYear(), month: today.getMonth() + 1 };
    const accountCalls = {
      core_calendar_get_calendar_upcoming_view: { courseid: 1, categoryid: 0 },
      core_calendar_get_calendar_day_view: { ...date, day: today.getDate() },
      core_calendar_get_calendar_monthly_view: date,
      core_calendar_get_action_events_by_courses: { courseids: list.map((c) => c.id) },
      core_course_get_enrolled_courses_with_action_events_by_timeline_classification: {
        classification: 'inprogress',
        limit: 0,
        offset: 0,
        sort: 'fullname',
        eventsfrom: now,
        eventsto: now + 60 * DAY,
      },
      core_course_get_recent_courses: { userid: userId, limit: 10 },
      block_recentlyaccesseditems_get_recent_items: { limit: 10 },
      block_starredcourses_get_starred_courses: { limit: 0, offset: 0 },
      message_popup_get_popup_notifications: {
        useridto: userId,
        newestfirst: true,
        limit: 20,
        offset: 0,
      },
      core_message_get_conversations: { userid: userId, limitnum: 5 },
      core_message_get_conversation_counts: { userid: userId },
      core_message_get_unread_conversation_counts: { userid: userId },
      core_message_get_user_message_preferences: { userid: userId },
      tool_mobile_get_plugins_supporting_mobile: {},
    };
    for (const [method, args] of Object.entries(accountCalls)) {
      const { data, error } = await call(method, args);
      const entry = (out.api[method] = error ? { error } : { shape: shape(data) });
      if (error) continue;
      if (method === 'core_calendar_get_calendar_monthly_view')
        entry.eventTypes = unique(
          (data.weeks ?? [])
            .flatMap((w) => w.days.flatMap((d) => d.events ?? []))
            .map((e) => `${e.modulename}/${e.eventtype}`),
        );
      if (method === 'message_popup_get_popup_notifications') {
        const list = data.notifications ?? [];
        entry.types = unique(list.map((n) => `${n.component}/${n.eventtype}`));
        entry.customdataKeys = unique(
          list.flatMap((n) => Object.keys(json(n.customdata) ?? {})),
        );
      }
      if (method === 'tool_mobile_get_plugins_supporting_mobile')
        entry.plugins = (data.plugins ?? []).map(({ component, version }) => ({
          component,
          version,
        }));
    }

    const plan = [];
    const add = (group, path, extra) => plan.push({ group, path, ...extra });
    for (const { id, modules } of out.courses) {
      add('course', `/course/view.php?id=${id}`);
      if (modules?.zoom) add('zoom list', `/mod/zoom/index.php?id=${id}`);
      add('video list', `/blocks/video/videoslist.php?courseid=${id}`);
    }
    for (const type of ['assign', 'quiz', 'forum', 'folder', 'page', 'questionnaire', 'zoom']) {
      const [first, ...rest] = candidates[type] ?? [];
      if (!first) continue;
      const picked = [first];
      if ((type === 'assign' || type === 'quiz') && rest.length)
        picked.push(rest.find((c) => c.differs !== first.differs) ?? rest[0]);
      for (const { id } of picked) add('activity', `/mod/${type}/view.php?id=${id}`);
      if (type === 'zoom')
        add('activity', `/mod/zoom/recordings.php?id=${first.id}`, { probe: true });
    }
    for (const path of [
      '/my/',
      '/calendar/view.php?view=upcoming',
      '/calendar/export.php',
      '/calendar/managesubscriptions.php',
      '/message/notificationpreferences.php',
      '/user/preferences.php',
      '/badges/mybadges.php',
      '/user/files.php',
      '/grade/report/overview/index.php',
      '/course/index.php',
      '/search/index.php',
    ])
      add('account', path);
    for (const path of [
      '/my/courses.php',
      '/blog/index.php',
      '/report/usersessions/user.php',
      '/admin/tool/dataprivacy/summary.php',
    ])
      add('account', path, { probe: true });
    for (const year of [2026, 2025, 2024])
      add('older year', `/${year}/my/`, { probe: true, year: true });

    const counts = {};
    for (const { group } of plan) counts[group] = (counts[group] ?? 0) + 1;
    const summary = Object.entries(counts).map(([group, n]) => `- ${group}: ${n}`);
    if (
      !confirm(
        `Open ${plan.length} pages?\n\n${summary.join('\n')}\n\nThis takes about 2 minutes. ` +
          'Course pages are opened as ordinary visits, so "recently viewed" will change. ' +
          'Nothing is submitted.',
      )
    )
      stop('cancelled, no pages opened');
    for (const [i, entry] of plan.entries()) {
      console.log(`Pages ${i + 1}/${plan.length}`);
      await page(entry);
    }
  }

  try {
    await run();
  } catch (e) {
    out.stopped = e instanceof Stop ? e.message : `script error: ${e.name}`;
    if (!(e instanceof Stop)) console.error(e);
  }

  const d = new Date();
  const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join('');
  const file = `moodle-recon-deep-${time}.json`;
  const text = JSON.stringify(out, null, 2)
    .replaceAll(sesskey, '<redacted>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([text], { type: 'application/json' })),
    download: file,
  });
  a.click(); // our own link, never added to the page
  console.log(
    `✅ ${out.courses.length} courses, ${Object.keys(out.pages).length} pages. ` +
      `${out.stopped ? `Stopped: ${out.stopped}. ` : ''}File: ${file}`,
  );
})();
