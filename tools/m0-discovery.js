// M0 discovery script — paste into the DevTools console on https://moodle.colman.ac.il/my/ while logged in.
// Runs read-only Moodle AJAX calls and downloads moodle-m0-discovery.json. The sesskey is redacted.
(async () => {
  const out = { ranAt: new Date().toISOString(), page: location.href, errors: [] };
  const base = M.cfg.wwwroot;
  const sesskey = M.cfg.sesskey;
  const now = Math.floor(Date.now() / 1000);
  const DAY = 86400;

  out.cfg = { ...M.cfg, sesskey: sesskey ? '<redacted len=' + sesskey.length + '>' : null };
  out.page_info = {
    htmlLang: document.documentElement.lang,
    htmlDir: document.documentElement.dir,
    bodyClasses: document.body.className,
    bootstrap5: !!document.querySelector('[data-bs-toggle],[data-bs-theme]'),
    userIdFromDom: document.querySelector('[data-userid]')?.dataset.userid ?? null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };

  async function call(methodname, args, opts = {}) {
    const key = opts.sesskey ?? sesskey;
    const t0 = performance.now();
    try {
      const r = await fetch(`${base}/lib/ajax/service.php?sesskey=${key}&info=${methodname}`, {
        method: 'POST',
        credentials: opts.credentials ?? 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ index: 0, methodname, args }]),
      });
      const text = await r.text();
      let json; try { json = JSON.parse(text); } catch { json = null; }
      return { status: r.status, ms: Math.round(performance.now() - t0), args,
               response: json ?? { nonJson: text.slice(0, 500) } };
    } catch (e) {
      return { args, fetchError: String(e) };
    }
  }

  // 1. Homework: timeline events (paged), now-14d .. now+60d
  const pages = [];
  let after = 0;
  for (let i = 0; i < 10; i++) {
    const res = await call('core_calendar_get_action_events_by_timesort', {
      timesortfrom: now - 14 * DAY, timesortto: now + 60 * DAY,
      aftereventid: after, limitnum: 50, limittononsuspendedevents: true,
    });
    pages.push(res);
    const d = res.response?.[0]?.data;
    if (!d || !d.events || d.events.length < 50) break;
    after = d.lastid;
  }
  out.timesort_pages = pages;

  // 1b. Same without end limit, looking further back (overdue items)
  out.timesort_open_ended = await call('core_calendar_get_action_events_by_timesort', {
    timesortfrom: now - 60 * DAY, aftereventid: 0, limitnum: 50, limittononsuspendedevents: true,
  });

  // 2. Courses
  out.courses_inprogress = await call('core_course_get_enrolled_courses_by_timeline_classification',
    { classification: 'inprogress', limit: 0, offset: 0, sort: 'fullname' });
  out.courses_all = await call('core_course_get_enrolled_courses_by_timeline_classification',
    { classification: 'all', limit: 0, offset: 0, sort: 'fullname' });

  // 3. Upcoming calendar view (alternate source)
  out.upcoming_view = await call('core_calendar_get_calendar_upcoming_view', { courseid: 1, categoryid: 0 });

  // 4. Unread counts (try useridto 0, then the real user id)
  const uid = Number(out.page_info.userIdFromDom) || 0;
  out.unread_messages = await call('core_message_get_unread_conversations_count', { useridto: 0 });
  if (out.unread_messages.response?.[0]?.error && uid)
    out.unread_messages_uid = await call('core_message_get_unread_conversations_count', { useridto: uid });
  out.unread_notifications = await call('message_popup_get_unread_popup_notification_count', { useridto: 0 });
  if (out.unread_notifications.response?.[0]?.error && uid)
    out.unread_notifications_uid = await call('message_popup_get_unread_popup_notification_count', { useridto: uid });

  // 5. Session
  out.session_time_remaining = await call('core_session_time_remaining', {});

  // 6. Error shapes (fixtures for tests)
  out.error_invalid_sesskey = await call('core_session_time_remaining', {}, { sesskey: 'invalid000' });
  out.error_logged_out = await call('core_session_time_remaining', {}, { credentials: 'omit' });
  out.error_not_ajax = await call('core_webservice_get_site_info', {});

  // 7. Can the extension get the sesskey by fetching /my/ HTML?
  try {
    const r = await fetch(`${base}/my/`, { credentials: 'include' });
    const html = await r.text();
    out.my_html = {
      status: r.status, finalUrl: r.url, length: html.length,
      regex_cfg_sesskey: /"sesskey":"([A-Za-z0-9]+)"/.test(html),
      regex_logout_sesskey: /logout\.php\?sesskey=([A-Za-z0-9]+)/.test(html),
    };
  } catch (e) { out.my_html = { fetchError: String(e) }; }

  // 8. Logged-out page fetch: where does it redirect? (SSO gateway detection)
  try {
    const r = await fetch(`${base}/my/`, { credentials: 'omit', redirect: 'manual' });
    out.my_logged_out = { type: r.type, status: r.status };
  } catch (e) { out.my_logged_out = { fetchError: String(e) }; }

  // 9. Version hints
  for (const p of ['/lib/upgrade.txt', '/UPGRADING.md', '/admin/environment.xml']) {
    try {
      const r = await fetch(base + p, { credentials: 'include' });
      out['version_hint_' + p] = { status: r.status, head: r.ok ? (await r.text()).slice(0, 400) : null };
    } catch (e) { out['version_hint_' + p] = { fetchError: String(e) }; }
  }

  // Download
  // Moodle also embeds the sesskey in event URLs (editurl), so redact it everywhere.
  const text = JSON.stringify(out, null, 2).replaceAll(sesskey, '<redacted>');
  const blob = new Blob([text], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'),
    { href: URL.createObjectURL(blob), download: 'moodle-m0-discovery.json' });
  document.body.appendChild(a); a.click(); a.remove();
  const ev = out.timesort_pages.flatMap(p => p.response?.[0]?.data?.events ?? []);
  console.log(`✅ Done. ${ev.length} timeline events found. File: moodle-m0-discovery.json`);
  console.table(ev.map(e => ({ course: e.course?.fullname, name: e.name,
    due: new Date(e.timesort * 1000).toLocaleString('he-IL'), overdue: e.overdue })));
})();
