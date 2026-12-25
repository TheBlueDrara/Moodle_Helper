# Moodle Helper: Chrome Extension Milestones

**Goal:** a Chrome extension that shows my open Moodle homework, which course each item belongs to and how much time is left, plus one-click access to the main Moodle functions.

**Definition of Done (v1):**
1. The popup shows a report of all open assignments/activities, with **course name**, **due date** and **time remaining**, sorted by deadline, with overdue items flagged.
2. Quick links open the main Moodle functions (dashboard, courses, calendar, messages, notifications, per-course assignments).
3. Works with my real college Moodle using my normal browser login. No password is stored.
4. Unit and E2E tests pass, and the manual checklist (M7) has been run against the real site.

---

## 0. Research summary (why the plan looks like this)

| Finding | Consequence |
|---|---|
| Israeli college Moodles are Hebrew/RTL and mostly sit behind SSO (SAML / NetIQ / OIDC / F5 gateways). **Colman** (`moodle.colman.ac.il`) uses a NetIQ gateway plus a SAML "משתמש מכללה" (college user) button. Confirmed in M0. | Username/password login and `/login/token.php` are unreliable. **Use the existing browser session.** |
| Moodle's own JS calls `POST /lib/ajax/service.php?sesskey=…` with JSON. It needs only the session cookie and the `sesskey` (found in `M.cfg.sesskey` on every page). It works even when web services are off. | This is the **primary data source**. |
| `core_calendar_get_action_events_by_timesort` is what the dashboard's Timeline block uses. It returns `name, course.fullname, timesort, overdue, url, action.actionable, modulename`. Submitted items usually drop out of the list. | One call (paged) gives the whole homework report. |
| `mod_assign_get_submission_status` is **not** AJAX-enabled (it needs a mobile WS token). | Submission status comes from `action.actionable`/`overdue`. Exact status per assignment is a later, optional step (scrape `/mod/assign/index.php?id=C`). |
| The iCal export (`/calendar/export_execute.php?userid&authtoken…`) works without a session. This is what Technion++ uses. | **Fallback** when logged out (optional, M6). |
| MV3 service-worker `fetch` sends cookies to hosts the extension has permission for. **Caveat:** this may fail if "Block third-party cookies" is on. | Fallback: run the fetch inside an open Moodle tab via `chrome.scripting.executeScript({world:'MAIN'})`. |
| Prior art: Technion++ (GPL-3, iCal), technion-deadlines (AJAX timesort, cleanest pattern), Moodle Buddy (AGPL, DOMParser + HTML-fixture test suite, has telemetry). | Borrow ideas, not code, unless we accept GPL/AGPL. No telemetry. |

### Key endpoints

```
POST {base}/lib/ajax/service.php?sesskey={sesskey}&info={method}
Body: [{"index":0,"methodname":"core_calendar_get_action_events_by_timesort",
        "args":{"timesortfrom":<now-60d>,"timesortto":<now+60d>,"limitnum":50,
                "limittononsuspendedevents":true,"aftereventid":0}}]
→ [{"error":false,"data":{"events":[...],"firstid":..,"lastid":..}}]
Errors: servicerequireslogin (logged out) | invalidsesskey (re-fetch sesskey, retry once)
```

Other useful AJAX methods: `core_course_get_enrolled_courses_by_timeline_classification` (course list), `core_message_get_unread_conversations_count` and `message_popup_get_unread_popup_notification_count` (`{useridto:0}` works for messages only; notifications need the real user ID), `core_session_time_remaining`.

### Quick-link URLs

| Function | Path |
|---|---|
| Dashboard | `/my/` |
| My courses | `/my/courses.php` |
| Calendar (upcoming) | `/calendar/view.php?view=upcoming` |
| Grades overview (not used, see M5) | `/grade/report/overview/index.php` |
| Messages | `/message/index.php` |
| Notifications | `/message/output/popup/notifications.php` |
| Course page | `/course/view.php?id={C}` |
| Course assignments | `/mod/assign/index.php?id={C}` |
| Course grades (not used, see M5) | `/grade/report/user/index.php?id={C}` |
| Profile / Files | `/user/profile.php`, `/user/files.php` |

---

## Tech stack

- **WXT** (Vite + TypeScript, MV3, generates the manifest, built-in i18n, fake-browser for tests)
- UI: **Preact** (or vanilla TS), CSS logical properties for RTL
- **zod** to validate Moodle responses
- **Vitest** (unit), **Playwright** (E2E with the unpacked extension), **moodle-docker** (local test Moodle)
- Permissions: `storage`, `alarms`, `notifications`, plus `optional_host_permissions: ["https://*.colman.ac.il/*"]` (any `https` site until 2026-12-24), requested for the one Moodle origin at setup

### Architecture

```
options page ──(user enters Moodle URL → chrome.permissions.request)──► storage.local.baseUrl
service worker (background)
  ├─ moodleClient.getSesskey()   fetch /my/ → regex "sesskey":"…"   (cache in storage.session)
  ├─ moodleClient.call(method,args)  POST service.php, retry once on invalidsesskey
  ├─ refresh()  → normalize events → storage.local.cache {items, fetchedAt}
  ├─ chrome.alarms 'refresh' every 30 min → refresh() → badge + notifications
  └─ fallback: executeScript(world:'MAIN') in an open Moodle tab
popup (+ optional side panel) ── reads cache instantly, asks SW to refresh
```

---

## Milestones

### M0: Discovery on the real site — DONE (2026-12-22)
- [x] Base URL `https://moodle.colman.ac.il`, no sub-path. Theme `annona`, Hebrew/RTL, Bootstrap 5. Error links point to the Moodle 5.2 docs (`/502/`), so it is probably 5.2.
- [x] Ran `tools/m0-discovery.js` on `/my/`; anonymized fixtures are in `tests/fixtures/`.

**Confirmed**
- Timesort, course list, upcoming view, unread messages and `core_session_time_remaining` all work over AJAX. The session lasts 8 h.
- `"sesskey":"…"` is present in the fetched `/my/` HTML.
- Every API error is HTTP 200 with `error: true`; the code is in `exception.errorcode` (`invalidsesskey`, `servicerequireslogin`, `servicenotavailable`, `accessdenied`).
- Logged-out `/my/` redirects.
- A service-worker `fetch` gets the login cookies (tested by the user, 2026-12-22).

**Findings that change the design**
1. **Timesort is not only homework.** 6 of 8 events were Zoom meetings (`modulename: zoom`, recurring, same URL). Show them in their own section, not in the homework list.
2. **Timesort hides completed items.** A quiz closing in 2 days was only in `core_calendar_get_calendar_upcoming_view` (`eventtype: close`, no `action`). The user confirmed they had already done it, so timesort is the right source for open homework. Do not merge in the upcoming view: it would bring back finished work.
3. **14 days back is too short.** Two overdue assignments (15 and 29 days old) appeared only with the 60-day lookback.
4. **`actionable: false` does not mean submitted.** Both overdue assignments had `overdue: true, actionable: false`, which probably means submissions are closed.
5. **Names contain HTML entities**, encoded differently per method (`&#34;` vs `&quot;`), so decode them. Use `activityname` as the title: `name` has a "יש להגיש את" prefix.
6. **`message_popup_get_unread_popup_notification_count` rejects `useridto: 0`** (`accessdenied`). Pass the real user ID (`M.cfg.userId`, or `userid` from `core_session_time_remaining`).
7. **Event `editurl` contains the live sesskey.** Never cache or log raw events.
8. `inprogress` and `all` returned the same 9 courses, and `enddate` is 0, so semester filtering can't rely on dates.

**Not tested yet:** the logged-out `/my/` redirect target. `timesort-empty.json` is hand-written, and there is no `/my/` HTML fixture yet.

### M1: Project skeleton (½ day)
- [x] `npx wxt@latest init` (TypeScript, Preact), `git init`, ESLint/Prettier, Vitest.
- [x] Manifest: name, icons, permissions above, `_locales/he` + `_locales/en`.
- [x] Loaded unpacked in `chrome://extensions` (user, 2026-12-22).
- **Exit:** `npm run dev` hot-reloads the extension, and `npm test` runs.

### M2: Settings and permissions (½ day)
- [x] Options page: Moodle URL input, normalized to the origin plus an optional path (e.g. Ariel's `/moodlestandalone`).
- [x] Call `chrome.permissions.request({origins:[origin+'/*']})` on click, and handle denial and `permissions.onRemoved`.
- [x] Open the options page automatically on first install.
- **Tests:** unit tests for URL normalization and validation.
- [x] (user) Try the real permission prompt in Chrome.
- **Exit:** the URL is saved and host permission is granted.

### M3: Moodle client (core) (1–2 days)
- [x] `getSesskey()`: fetch `/my/`, then regex. Detect a redirect to the login page or SSO gateway and return `NOT_LOGGED_IN`.
- [x] `call(method,args)`: POST to service.php and parse `{error,data,exception}`. On `invalidsesskey`, clear the sesskey and retry once.
- [x] `getOpenItems()`: paged timesort (`aftereventid=lastid`) from now−60d to now+60d. Return `zoom` events separately from homework.
- [x] `normalize()`: produce `{id, title, course:{id,name,url}, dueAt, overdue, actionable, type, url}`. Title comes from `activityname`, with HTML entities decoded. Strip HTML (no `innerHTML`) and only allow URLs under the base.
- [x] zod schemas, plus typed errors: `NOT_LOGGED_IN | NO_PERMISSION | NETWORK | UNEXPECTED_SHAPE`.
- *(Dropped: direct fetch works in the user's Chrome)* Fallback when the SW fetch fails because of cookie blocking: `executeScript({world:'MAIN'})` in a Moodle tab.
- **Tests (Vitest):** sesskey regex on HTML fixtures, normalization from JSON fixtures, retry-on-invalidsesskey, login detection, paging, malicious HTML in `name`.
- [x] (user) Checked on the real site, 2026-12-22.
- **Exit:** from the SW console, `refresh()` returns my real homework list.

### M4: Homework report UI (DoD #1) (1–2 days)
- [x] Popup lists items grouped as **Overdue / Today / This week / Later**, each with title, course name, due date (`Intl.DateTimeFormat('he-IL')`) and time remaining (`Intl.RelativeTimeFormat`).
- [x] Overdue items that still accept submissions (`actionable: true`) go at the top. Closed ones (`overdue: true, actionable: false`) go in a collapsed section at the bottom.
- [x] Separate "next Zoom meeting" section with a join link, apart from homework.
- [x] Clicking an item opens it in Moodle.
- [x] Filter by course, only with 8 or more open tasks from 2 courses (0.14.0, 2026-12-24).
- [x] States: loading, empty ("No open tasks 🎉"), not logged in (button "Open Moodle to log in"), error, "last updated X min ago" with a refresh button.
- [x] Cache shows instantly, then a background refresh runs.
- [x] Hebrew RTL by default (`dir="rtl"`), `dir="auto"` on Moodle titles, dark mode via `prefers-color-scheme`.
- [x] English toggle: dropped. The extension is always in Hebrew (user, 2026-12-24).
- **Tests:** component tests for grouping and countdown with fake timers (DST and the Asia/Jerusalem timezone).
- [x] (user) Checked on the real site, 2026-12-22.
- **Exit:** DoD #1 met on the real site.

### M5: Quick access to Moodle functions (DoD #2) (½–1 day)
- [x] Quick-link bar: Dashboard, Courses, Calendar, Messages, Notifications.
- [x] Unread counts on Messages/Notifications (the two count methods).
- [x] "My courses" section from `core_course_get_enrolled_courses_by_timeline_classification` (`inprogress`), with links per course: course page and assignments. No per-course grades link: `/grade/report/user/index.php` fails with "משתמש שגוי" when a course hides its gradebook (`showgrades` off), and the course list does not expose that setting. The assignments page shows assignment grades.
- [x] (user) Checked links on the real site, 2026-12-22. Only the per-course grades link failed, and it was removed. The Grades overview opens but is empty, so that quick link was removed too: Colman keeps grades in מידע-נט.
- **Exit:** DoD #2 met.

### M6: Background refresh and alerts (1 day)
- [x] `chrome.alarms` every 30 min. Recreate the alarm on SW startup if it's missing.
- [x] Badge: count of open homework that is overdue or due within 48 h (red if any is overdue). Closed work never counts. Clear it on zero.
- [x] Notifications 3 days before a deadline (user's choice; no 24 h or 3 h reminders by default). Store the IDs already sent to avoid duplicates.
- [x] Settings: reminders on/off, and how many days before (1, 2, 3, 5 or 7; 0.12.0, 2026-12-24).
- [x] Settings: how often to check Moodle: 15, 30, 60 or 180 minutes (0.14.0, 2026-12-24).
- *(Dropped, 2026-12-24)* iCal export fallback for when logged out: the link holds a secret key that would have to be saved, and it can't tell what was submitted.
- [x] Side panel reusing the popup's list, opened from a button in the popup (0.13.0, 2026-12-24).
- [x] (user) Checked the alarm and a notification in Chrome, 2026-12-22.
- **Tests:** unit tests for badge logic and notification dedupe with fake timers.

### M7: Testing and hardening (2 days)
1. **Unit (Vitest):** all pure logic, aiming for ≥80% coverage on `moodleClient` and `normalize`.
2. *(Not done, optional: the mock Moodle and the real site cover this so far.)* **Local Moodle integration:** `moodlehq/moodle-docker` (pgsql) at `http://localhost:8000`, seeded by `tests/moodle/seed.feature` via `admin/tool/generator/cli/runtestscenario.php`. Seed a student, 3 courses (some with Hebrew names) and assignments (overdue, due today, next week, already submitted).
3. **E2E (Playwright), done:** `npm run test:e2e` runs the built extension in Chromium against a mock Moodle (`tests/e2e/mockMoodle.ts`): HTTPS, cookie login, SSO redirect, sesskey checks and paging, with the anonymized fixtures. The `e2e` build has access to `https://moodle.test/*`, since a test can't click the permission prompt.
4. **Real-site smoke test (manual, my account):** use a persistent Playwright/Chrome profile where *I* log in by hand through SSO. **No credentials in code, env files or the repo.**
5. **Manual checklist:**
   - [x] First run: URL, then the permission prompt (real Chrome)
   - [x] Logged out, then the login prompt; log in, then data appears (E2E)
   - [x] Session expires while the popup is open (E2E)
   - [x] 0 items / many items (50+, paging) (E2E)
   - [x] Overdue items flagged (real homework, clock moved forward, 2026-12-24)
   - [x] Badge count correct and clears (the same way, 2026-12-24)
   - [x] No duplicate notifications (unit + E2E)
   - [x] Browser restart: the refresh alarm is there again, 30 minutes ahead (clean Chromium profile, 2026-12-25; not watched for the full 30 minutes)
   - [x] Permission revoked: clear message (real site, 2026-12-23)
   - [x] Third-party cookies blocked: fallback works (E2E; direct fetch still works, no fallback needed)
   - [x] RTL plus long mixed Hebrew/English course names (E2E screenshots)
   - [x] Dark mode (real site, 2026-12-23)
   - The proof for each line is in [DOD.md](DOD.md).
- **Exit:** all automated tests are green and the checklist passes on the real site, so **DoD met**.

### M8: Packaging (½ day)
- [x] README (setup, permissions explained, privacy). 2026-12-24.
- [x] `npm run zip`, version 0.9.0, tried as a fresh install. 1.0.0 comes after the last manual checks (M7). Personal use: load unpacked.
- Chrome Web Store: dropped by the user, 2026-12-25.
- [ ] CI with GitHub Actions: `.github/workflows/checks.yml` is written (2026-12-24). It can only be tried once the repo is on GitHub.

### Recon: what does the site offer? (before choosing new features)
**Goal:** know what Moodle can give a student at Colman, so new features rest on data that really exists.

1. **Collect (done 2026-12-22):** the user runs `tools/recon.js` in the console on `/my/` (about a minute) and puts `moodle-recon.json` in `private/`. It is read-only, sends one request at a time, never opens an activity, and saves field names and counts instead of grades or messages.
2. **Map (Moodle done, see [FEATURES.md](FEATURES.md); מידע-נט next):** for each area, record what exists, how to read it (AJAX call or page) and how reliable it is.

| Area | Question | Source |
|---|---|---|
| Site | Version, mobile service, disabled features | `tool_mobile_get_public_config` |
| Course content | Which activity types does each course use? | `core_courseformat_get_state` |
| Submission status and grades | Can we show submitted / graded / grade per assignment? | `core_courseformat_get_overview_information` |
| What's new | Can we show new files and changes since the last visit? | `core_course_get_updates_since` |
| Notifications | Which kinds does Colman send? | `message_popup_get_popup_notifications` |
| Zoom | Schedule, recordings | `/mod/zoom/index.php?id=` |
| Other pages | Menus, tabs, blocks, college links such as מידע-נט | page scan |

3. **Choose:** list candidate features with value, effort and risk; the user picks; then write milestones.
- **Exit:** a feature map in this repo and a chosen list of next features.

### v2: one dashboard for Moodle and מידע-נט (D1 approved 2026-12-22)
**Goal:** one full-page dashboard with Today, Homework, Grades and exams, and What's new. The popup stays the quick view.

**Rules for מידע-נט:** the extension reads only pages the user opened. It sends no requests there, never touches the login, and shows when the data was last read. Hidden form fields (ID number, token) are never read. A "delete my data" button clears everything.

- **D1: Dashboard page and assignment tracker (done, checked on the real site 2026-12-23).** Full-page view opened from the popup. All assignments and quizzes per course with due date, status and grade. The grade and status fields are confirmed (FEATURES.md, deep recon). Fetched when the dashboard opens, not every 30 minutes.
  - **Exit:** status and grades match Moodle's own activity page for three courses.
- **Tests from מידע-נט (moved up, user's choice 2026-12-23; in progress).** Dashboard section with one row per test: course, test, grade or status, last appeal date, and the site's two file buttons. The list is saved when the user opens בחינות / הצגת מחברות - בחינה. A dashboard button presses the site's own button in that open tab, only on the user's click. The appeal button is never touched. Separate permission for `wwwi.colman.ac.il`, plus `scripting`.
  - **Exit:** both files of the math midterm open from the dashboard.
- **Test score from the files (done 2026-12-23).** The user confirmed that the math score worked out this way is their real grade. For multiple-choice tests, "שאלון ופתרון" is a sheet with one row per form number (מס' שאלון): the answers and the count of correct ones. The user would type the form number from their notebook once, and the extension would show only that row's result. Limits: this is not an official grade, a few form numbers appear twice, and the sheet holds other students' answers, so nothing but the user's own result may be kept.
- **D2: What changed since my last visit? (done 2026-12-23, without hiding single items)** New files, posts and grades per course, and moved deadlines (old and new time). Each change links to its source. "Seen" button, and hide single items. Posts about grades ("ציון", "ציוני" in the title) are linked in their own card below Tests (built and checked on the real site 2026-12-23). The math test grade is not in such a post: that course has none. Only post titles are read, never the post (other students' ID numbers and grades). Checked when the dashboard opens or on Refresh. If a check fails, say "not checked", never "no changes".
  - **Exit:** a new file in a real course shows up once, then clears. The math grade post is linked.
- **D3: What's next? (done 2026-12-23. Left out for now: "Continue where I stopped", shortcuts to official screens, linking course names between the sites)** Top of the dashboard: next lesson with room and link, nearest open task, next exam. Also "Continue where I stopped" (one confirmed Moodle call) and a clear status per task: to submit, submitted, has feedback, not checked. Lessons and exam dates come from מידע-נט pages the user opened, using the access from the Tests section. Unclear lesson link: link to the course page. Course names that don't match between the sites: the user links them once.
  - **Exit:** lesson and exam match מידע-נט, and the page still works with מידע-נט turned off.
- **Marathons (user, 2026-12-23; first version done, checked on the real site).** Show upcoming review sessions: course, date, time, and the Zoom link once it exists. Source: posts on the course's לוח הודעות with "מרתון" in the title. The title often holds a date ("מרתון 24/12/26"), but the time and changes are inside the post, and the link comes in a later post or as a Zoom item in the course.
  - **First version:** title, date from the title, link to the post. Unlike grade posts, these hold no student data, so reading the post for the time can come next.
  - **Exit:** the math marathon of 24 December shows with the right date and opens the right post.
- **D4 (done 2026-12-23, except final grades).** Final grades only once the first number appears on the grades list; the average stays מידע-נט's own (a line points to it). Built: exam reminders and the "What do I need in the exam?" calculator. Page structures are in FEATURES.md.
  - **Exit:** values match the site, and a changed page layout gives a clear message instead of wrong data.
- **Dashboard with big tabs (done 2026-12-23, user's request).** What's next, What's new, Courses, Tests and grades. All courses are equal rows with
  short names. Search (D5) goes at the top of Courses.
- **D5: Alerts and search (built 2026-12-24, checks on real data are open in DOD.md).** New grade alert, and search over all course files and activities. Hebrew search also finds מידע-נט screens ("אישור לימודים"). Optional: latest Zoom recordings and videos per course.
- **D6: Study tools (new, from the user's list 2026-12-23).** The calendar file came first and is built (2026-12-24, one real import is open). Then favourites, notes and study packs as one tool: a study pack per course, built 2026-12-24 (`docs/D6-STUDY-PACK.md`). Copy link and keyboard shortcuts are dropped. All saved locally.
- **Shortcuts to official screens** (with D3): contact the lecturer, dean's office, documents, tuition. Links only. The extension never fills in, sends, pays or saves amounts. The one exception is D7.
- **D7: Ask for a שעת קבלה (user's request, 2026-12-23).** A button per course sends the lecturer a request for a practice session. The lecturer answers with a link to the session.
  - **Flow (`ux-expert`, 2026-12-23):** a button beside each course opens the college's form with a complete Hebrew message already in it. The user can change it there, then presses the site's own "ביצוע". No editor in the dashboard. The first version leaves out the link to existing "קישור לשעת קבלה" items.
  - **Route (checked on the real site 2026-12-23, nothing sent):** "פניה למרצה" on the course page. It posts `WhatToDo` and `CourseCode` to מידע-נט's `login.aspx`, which opens the college's form with the lecturer already chosen. Fields: two phones, email, message (required, rich text), attachment. "ביצוע" sends it. The email field suggests the answer comes by email; not confirmed.
  - **Build idea:** open that form from the dashboard and fill in the message. The user reads it and presses the site's own "ביצוע". So the extension never sends anything itself. (Replaced by the user's decision of 2026-12-24: one press on "שליחה" sends, see [D7-SEND.md](D7-SEND.md).)
  - **Show first what already exists:** some courses have fixed hours. The math course has Zoom items named "קישור לשעת קבלה", and מידע-נט has a page כללי / שעות קבלה מרצים (course, lecturer, day, hours, room, email, notes; often without hours filled in).
  - **Rules:** never sends by itself, in the background or to several lecturers at once. No automatic retry: after an unclear failure, tell the user to check before sending again. Shows who gets the message, and when a request was last sent for that course, so nobody is asked twice by accident. The text is not kept after sending.
  - **Later, if possible:** show when the lecturer has answered. This depends on the route: the extension can't read the user's email.
  - **Exit:** one real request, approved by the user, reaches a lecturer, and the answer arrives.
- **D8: Five tabs and one colour per course (user's request, 2026-12-24).** Tabs by type, no repeats, messages by topic. Decisions and plan: `docs/D8-TABS.md`.

Each step: plan with a strong model, code with the `coder` agent, ponytail review, browser tests, then a check on the real site.

### Later (post-DoD ideas)
- Exact submission status per assignment (scrape `/mod/assign/index.php?id=C`)
- Export deadlines to Google Calendar
- New grades / new course material alerts
- Firefox build (WXT supports it)

---

## Security and privacy rules
- Never store or ask for the Moodle password. Rely only on the browser session; keep the sesskey in `storage.session`.
- Host access is limited to the single Moodle origin. No `<all_urls>`, `cookies`, `tabs` or `webRequest`.
- Render Moodle data with `textContent` only and validate every link's origin.
- No analytics or remote code. Keep the MV3 default CSP.
- Low-frequency polling (≥15 min) to be gentle on the college server.

## Estimated total: ~8–11 working days part-time

## Sources
- Moodle 4.4 source: `lib/db/services.php`, `lib/ajax/service.php`, `calendar/externallib.php`, `mod/assign/db/services.php`, `calendar/export_execute.php` (github.com/moodle/moodle, MOODLE_404_STABLE)
- https://docs.moodle.org/en/Moodle_app_guide_for_admins · https://docs.moodle.org/404/en/Calendar_export
- https://developer.chrome.com/docs/extensions/develop/concepts/network-requests · …/storage-and-cookies · …/reference/api/alarms · …/reference/api/sidePanel
- https://playwright.dev/docs/chrome-extensions · https://wxt.dev · https://github.com/moodlehq/moodle-docker · https://moodledev.io/general/development/tools/generator
- Prior art: github.com/TheBooker66/Technion-Plus-Plus · github.com/RomeoCoding/technion-deadlines · github.com/marcelreppi/moodle-buddy
