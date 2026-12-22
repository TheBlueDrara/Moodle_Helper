// Recon script: maps what Moodle offers a student. Paste into the DevTools console on
// https://moodle.colman.ac.il/my/ while logged in. Takes about a minute, then downloads
// moodle-recon.json (git-ignored).
//
// Read-only and gentle: one request at a time, no form is submitted, and no activity is opened
// (opening one can mark it as done). It does open one course page and a few index pages, which
// Moodle logs as ordinary visits.
//
// Private data: message text, grades and file contents are not saved, only field names and types.
// Page titles, menu labels, activity types and counts are saved.
(async () => {
  const { wwwroot: base, sesskey, userId } = M.cfg;
  const now = Math.floor(Date.now() / 1000);
  const DAY = 86400;
  const out = { ranAt: new Date().toISOString(), api: {}, courses: [], pages: {} };
  const pause = () => new Promise((resolve) => setTimeout(resolve, 150));

  /** Keeps the structure of a response and drops its values. */
  function shape(value, depth = 0) {
    if (value === null) return 'null';
    if (Array.isArray(value))
      return { count: value.length, item: value.length ? shape(value[0], depth + 1) : null };
    if (typeof value !== 'object') return typeof value;
    if (depth > 6) return 'object';
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v, depth + 1)]));
  }

  async function call(methodname, args) {
    await pause();
    try {
      const r = await fetch(
        `${base}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}&nosessionupdate=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([{ index: 0, methodname, args }]),
        },
      );
      const [result] = await r.json();
      return result.error ? { error: result.exception.errorcode } : { data: result.data };
    } catch (e) {
      return { error: String(e) };
    }
  }

  // 1. Site settings and version hints. These are public, so values are kept.
  console.log('1/4 Site and account…');
  out.api.tool_mobile_get_public_config = await call('tool_mobile_get_public_config', {});

  // 2. Account-level calls: is each available, and what fields does it return?
  const today = new Date();
  const accountCalls = {
    core_course_get_recent_courses: { userid: userId, limit: 5 },
    block_starredcourses_get_starred_courses: { limit: 5, offset: 0 },
    block_recentlyaccesseditems_get_recent_items: { limit: 5 },
    core_calendar_get_calendar_monthly_view: {
      year: today.getFullYear(),
      month: today.getMonth() + 1,
    },
    message_popup_get_popup_notifications: {
      useridto: userId,
      newestfirst: true,
      limit: 20,
      offset: 0,
    },
    core_message_get_conversation_counts: { userid: userId },
    core_message_get_unread_conversation_counts: { userid: userId },
    tool_lp_data_for_plans_page: { userid: userId },
    core_ai_get_policy_status: { userid: userId },
  };
  for (const [method, args] of Object.entries(accountCalls)) {
    const { data, error } = await call(method, args);
    out.api[method] = error ? { error } : { shape: shape(data) };
    if (method === 'message_popup_get_popup_notifications' && data) {
      out.notificationTypes = [
        ...new Set(data.notifications.map((n) => `${n.component}/${n.eventtype}`)),
      ];
    }
  }

  // 3. What each course contains.
  console.log('2/4 Courses…');
  const enrolled = await call('core_course_get_enrolled_courses_by_timeline_classification', {
    classification: 'all',
    limit: 0,
    offset: 0,
    sort: 'fullname',
  });
  const overviewSeen = {};
  for (const course of enrolled.data?.courses ?? []) {
    const info = { id: course.id, name: course.fullname };
    out.courses.push(info);
    const state = await call('core_courseformat_get_state', { courseid: course.id });
    if (state.error) info.stateError = state.error;
    else {
      const parsed = JSON.parse(state.data); // Moodle returns this one as text
      out.stateShape ??= shape(parsed);
      info.sections = parsed.section?.length;
      info.modules = {};
      for (const cm of parsed.cm ?? []) {
        const type = cm.module ?? cm.modname ?? 'unknown';
        info.modules[type] = (info.modules[type] ?? 0) + 1;
      }
    }

    const updates = await call('core_course_get_updates_since', {
      courseid: course.id,
      since: now - 14 * DAY,
    });
    info.updates = updates.error ?? {
      changed: updates.data.instances?.length,
      areas: [
        ...new Set((updates.data.instances ?? []).flatMap((i) => i.updates.map((u) => u.name))),
      ],
    };

    // Per-activity table: due dates, submission status, grades. Only the columns are saved.
    info.overview = {};
    for (const mod of Object.keys(info.modules ?? {})) {
      const { data, error } = await call('core_courseformat_get_overview_information', {
        courseid: course.id,
        modname: mod,
      });
      info.overview[mod] = error ?? { activities: data.activities?.length };
      if (error || overviewSeen[mod]) continue;
      const items = data.activities?.[0]?.items ?? [];
      overviewSeen[mod] = {
        headers: data.headers,
        shape: shape(data),
        contentShapes: items.map((item) => {
          let content = null;
          try {
            content = shape(JSON.parse(item.contentjson));
          } catch {
            // not every item has JSON content
          }
          return { key: item.key, type: item.contenttype, content };
        }),
      };
    }
  }
  out.overviewByModule = overviewSeen;

  // 4. Menus, tabs, blocks and links on the main pages.
  console.log('3/4 Pages…');
  const text = (el) => el.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
  async function page(path) {
    await pause();
    try {
      const r = await fetch(base + path, { redirect: 'manual' });
      if (r.type === 'opaqueredirect') return { redirect: true };
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const links = {};
      const external = {};
      for (const a of doc.querySelectorAll('a[href]')) {
        let url;
        try {
          url = new URL(a.getAttribute('href'), base + path);
        } catch {
          continue;
        }
        if (!url.protocol.startsWith('http')) continue;
        // Parameter names only: values can hold IDs and session keys.
        const names = [...new Set(url.searchParams.keys())].join('&');
        const key = url.pathname + (names && `?${names}`);
        if (url.origin === new URL(base).origin) links[key] ??= text(a);
        else external[url.origin + url.pathname] ??= text(a);
      }
      return {
        status: r.status,
        title: doc.title,
        error: doc.querySelector('.errormessage, [data-rel="fatalerror"]')
          ? text(doc.querySelector('.errormessage, [data-rel="fatalerror"]'))
          : undefined,
        tabs: [...doc.querySelectorAll('.secondary-navigation a')].map(text),
        blocks: [...doc.querySelectorAll('[data-block]')].map((b) => b.dataset.block),
        tableHeaders: [...doc.querySelectorAll('table th[scope="col"], thead th')].map(text),
        links,
        external,
      };
    } catch (e) {
      return { error: String(e) };
    }
  }
  const total = (c) => Object.values(c.modules ?? {}).reduce((a, b) => a + b, 0);
  const busiest = [...out.courses].sort((a, b) => total(b) - total(a))[0];
  const withZoom = out.courses.find((c) => c.modules?.zoom);
  const withForum = out.courses.find((c) => c.modules?.forum);
  const paths = [
    '/my/',
    '/my/courses.php',
    '/user/preferences.php',
    '/message/notificationpreferences.php',
    '/calendar/export.php',
    '/badges/mybadges.php',
    '/mod/forum/user.php',
    '/course/index.php',
    '/search/index.php',
    busiest && `/course/view.php?id=${busiest.id}`,
    withZoom && `/mod/zoom/index.php?id=${withZoom.id}`,
    withForum && `/mod/forum/index.php?id=${withForum.id}`,
  ];
  for (const path of paths.filter(Boolean)) out.pages[path] = await page(path);

  console.log('4/4 Saving…');
  const json = JSON.stringify(out, null, 2).replaceAll(sesskey, '<redacted>');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([json], { type: 'application/json' })),
    download: 'moodle-recon.json',
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  console.log(`✅ Done: ${out.courses.length} courses. File: moodle-recon.json`);
})();
