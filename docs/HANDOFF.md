# Handoff: Moodle Helper

State on 2026-12-23. Rules for working here are in [CLAUDE.md](../CLAUDE.md); the full plan is in [MILESTONES.md](MILESTONES.md).

## What it is
A Chrome extension for Colman's Moodle (https://moodle.colman.ac.il). It uses the browser's normal login and never sees the password.

Working today:
- Popup with open homework: course, due date, time left. Groups: overdue but still open, today, next 7 days, later, and a collapsed "submissions closed" section.
- Next Zoom meeting, quick links with unread counts, and the course list.
- Refresh every 30 minutes, a number on the icon, and one reminder 3 days before a deadline (can be turned off).
- Always in Hebrew, whatever Chrome's language is. Light and dark mode.

## Status
| Milestone | State |
|---|---|
| M0–M6 | Done, and used on the real site by the user |
| v2 dashboard | D1 to D4 done, except final grades. D7 is in progress |
| M7 testing | Browser tests done. Manual checks left, see below |
| Moodle recon | Done. Results and feature ideas are in [FEATURES.md](FEATURES.md) |
| מידע-נט recon | Done, including the exam plan and the timetable (2026-12-23) |
| M8 packaging | Not started (README, zip, CI) |

**Dashboard with big tabs: done and committed (2026-12-23, evening), checked on the real site.** Asked for by the user: one long page was hard
to read, and five of the nine courses were only listed at the very bottom.
- **Tabs:** `entrypoints/dashboard/App.tsx`. Plain hash links that stay at the top: `#next` (first), `#new` (with a count), `#courses`, `#tests`.
  All four panels stay mounted, so typed input survives a switch. No element id may equal a tab's hash. Problems show on every tab;
  old lesson times are only mentioned inside What's next.
- **Courses:** all as equal closed rows with their state. Tests from מידע-נט are not placed under a course, because they match by name only.
- **Short names:** `lib/courseName.ts` drops the year and semester, and the lecturer only when מידע-נט has the same course name (six of nine).
  For display and for the שעת קבלה message (user's request). Never saved.
- **Finished quizzes:** Moodle's course page gives quizzes no status. `markFinished` in `lib/moodle/tracker.ts` uses the homework list, which
  leaves out finished ones. Without a fresh list, a quiz counts as open.

**Hebrew only: done and committed (user, 2026-12-24: "the extention should be all in hebrew").** `public/_locales/en` is gone, so Chrome always
falls back to Hebrew. One browser test starts Chrome in English and checks the screens stay Hebrew. `relativeTime` strips the number that Hebrew
Chrome adds ("בעוד יומיים (2)"). Checked in the real window (English Chrome): 308 unit and 15 browser tests pass (24 before: nine ran once per language).
- The user must reload the extension and reopen its tabs; until then Chrome keeps the old texts.

**In progress: a new look (user, 2026-12-24: "i want improvments in UX UI design", "propoe me the different looks").**
- **Skills installed** in `~/.claude/skills` with the user's OK, copied from GitHub after a check, not through an installer: `frontend-design` (anthropics/skills
  `719bc4d`), `ui-ux-pro-max` (nextlevelbuilder `ac91467`, without its tests), `web-design-guidelines` (vercel-labs `18e8440`).
- **User's choice (2026-12-24):** look C's style, but other colours and a cleaner order. Nothing is built yet. Decisions:
  - **Tabs by type:** מטלות, הודעות, מבחנים וציונים, חומרי לימוד, מערכת שעות. Each item has one home; inside each tab, items are grouped by course.
  - **One short line above the tabs** (next task, lesson, exam): the only allowed repeat.
  - **Messages:** topic first, then course. Topics come from the title only (posts are never fetched); unclear titles go to כללי.
  - **Colours:** every course has its own background colour, the same in every tab, so the user groups by colour. Tabs use colours no course has.
- **Approved (2026-12-24):** soft course colours; grades divided per course into "מבחנים ובחנים" and "מטלות"; two extra message topics.
- **Step 1 (data): done and committed.** All post titles (`posts` in the tracker), `lib/moodle/topics.ts`, `findCourse` in `lib/courseName.ts`,
  `lib/courseColor.ts`. 351 unit and 15 browser tests pass. In the real window: all nine boards read (48 titles), nine colours saved.
  Titles are saved on this computer only; a post is never opened (three tests guard that).
- **Designed:** split grades and all missing states. The screen spec is `docs/D8-SPEC.md`, the data rules are in `docs/D8-TABS.md`, pictures and CSS are in
  `private/looks/plan/`.
- **Step 2a, `lib/tabs.ts`: written and run on the real data.** All 34 activities appear exactly once. The real data also showed three wrong rules (a coming exam
  listed twice, a lesson and its Zoom meeting listed twice, a quiz given as an assignment); the rules are in `docs/D8-TABS.md` and `coder` fixes them first.
- **Step 2b is done** (2026-12-24, 11:20): the five tabs, the line on top, course colours, מידע-נט in the settings. Reviewed by `ux-expert` (all 16 points fixed).
  Checks: 374 unit and 15 browser tests pass. In the real window: no item twice, one colour per course in every tab, no errors, no overflow.
  The user was asked to reload the extension and look at it.
- **Step 3, the popup, is being built by `coder`** (task: `brief-3.md` in the scratchpad): each row in its course's colour with the short name, the same labels
  for urgent and late as the dashboard, no white cards. The list stays sorted by deadline.
- **Checked on the real site:** every lesson, exam and test name matches exactly one Moodle course. The topic rules were tried on 43 real titles, read by
  clicking, list pages only. The test window is logged in (10:20).
- **D5's open search check is done:** seven real searches gave the expected results ("מטלה 8", "אישור לימודים", no result for nonsense).
- Old looks: `private/looks/`.

**D6, the calendar file: built and committed (2026-12-24).** `lib/calendar.ts` (events and file), `entrypoints/dashboard/Calendar.tsx` (preview, at the bottom
of מערכת שעות), `parts.tsx` (pieces shared by the tabs). Open homework and coming exams only. No new permission, nothing is sent.
- **Rules that are easy to break:** timed events have no end (the standard forbids an equal one, and none is known). Exam IDs have no date, so a moved
  exam keeps its ID. The preview and the file use the same `parts`. Exams of a disconnected מידע-נט are never exported.
- **Checked on real data:** 13 coming exams and 2 deadlines equal the saved exam plan and homework list. The copy is in `private/downloads/calendar-check.ics`.
- **Open, needs the user:** one real import into a new, separate calendar. Look at events without an end time, at mixed Hebrew and English titles,
  and at what a second import does.
- **Later, the user's choice:** favourites, notes, study packs, copy link, shortcuts (rest of D6), or M8 packaging.

**D5, search and the new grade alert: built and committed (2026-12-24).**
- **Search:** `lib/moodle/search.ts`, `entrypoints/dashboard/Search.tsx`, first card in the Courses tab. By name only. The list is loaded on first use and
  after 24 hours, one call per course. The query is never saved, and nothing opens without a click.
- **Grade alert:** `lib/gradeAlerts.ts`, `lib/moodle/knownGrades.ts`. From the 30-minute alarm, at most every 6 hours. Never shows the grade. Grades the
  dashboard already loaded are not announced. Switch in the settings.
- **Finished quizzes while logged out:** the saved homework list is used when it is as recent as the course data (`App.tsx`).
- **Search on the real courses: checked** (2026-12-24). The grade alert still waits for a newly published grade.
- **Checking a login:** look at the address and the page of the test window itself. An open dashboard keeps an old "Updated" text until it is reloaded.

**Done and committed (`c48db9d`, 2026-12-23):** dashboard with assignments and grades (D1), Tests section from מידע-נט, grade posts, all 9 courses, new look, sorted folders. Checked on the real site.

**Done and committed (`0cec817`, 2026-12-23), checked on the real Moodle:**
- **Test score from the files:** `lib/yedion/score.ts`, `entrypoints/dashboard/Score.tsx`. Limit: a sheet is matched by course code only, so another test's sheet of the same course would be accepted.
- **What's new:** `lib/moodle/changes.ts`, `entrypoints/dashboard/WhatsNew.tsx`. New files, posts, grades and moved deadlines since the last "Seen". Moodle gives no date for files.
- **What's next, with marathons:** `lib/next.ts`, `entrypoints/dashboard/WhatsNext.tsx`, `lib/yedion/schedule.ts`, `lib/moodle/marathons.ts`. Lessons and exams are saved when the user opens those מידע-נט pages. The readers were checked on the real pages. Not checked there: lessons and exams inside the card, because the test window has no מידע-נט permission (only the user can approve Chrome's prompt).

**D4, done and committed (`c4d3d30`, 2026-12-23):**
- **Exam reminders:** `lib/alerts.ts`. One, 3 days before, same setting as homework. Works without Moodle, but only while מידע-נט is connected. A click opens the dashboard. Dates are as old as the last visit to the exam plan, and the reminder says so. Not seen yet: a real exam notification (does Chrome cut its text off?). The first is expected on 2 January 2027.
- **"What do I need in the exam?":** `lib/needed.ts`, `entrypoints/dashboard/Needed.tsx`. Nothing is stored. Tried in the test window.
- **Not built: final grades.** Wait until the first number appears on the grades list. No calculated average: a line in Tests points to מידע-נט's own "ציון ממוצע" screen.

**Test window:** after `chrome.runtime.reload()` the unpacked extension stays off unless Developer mode is on in that profile. It is on now (own profile of `tools/browser.mjs`, not the user's Chrome).

The user asked (2026-12-23) to keep going step by step without stopping, ask only real questions, and commit at the end with a summary.

**State of the code (2026-12-23, late evening):** all checks pass (308 unit, 24 browser tests), and the production build matches the last commit (D7 and the lessons fix).

After each: ponytail review, `ux-expert` screenshots, all checks, build, a look in the real site with `tools/browser.mjs`, handoff update.

**Manual checks left (M7):** real badge and overdue item when one exists, alarm after a Chrome restart, revoked permission, long mixed-language names, dark mode. The first real reminder is expected late on 25 December 2026.

## Recon so far
Results are in [FEATURES.md](FEATURES.md). Raw output goes in `private/`, which is git-ignored.

| Script | Covers | State |
|---|---|---|
| `tools/m0-discovery.js` | Homework feed, error shapes | Done |
| `tools/recon.js` | Moodle calls, course contents, main pages | Done |
| `tools/moodle-deep-recon.js` | Moodle in depth: every course and activity type, grade and status columns, changes, Zoom and video pages, older years | Done. 9 courses and 50 pages, no errors |
| `tools/yedion-recon.js` | מידע-נט menu and viewing pages | Done: 8 pages and 4 query results. |

Rules for every recon script: the user runs it, it asks before opening pages, never submits forms, saves structure instead of values, and is reviewed before use.

The user asked (2026-12-23) that Claude gets site data itself. Pages behind the login can't be reached from here, so use captures, Moodle's source and public pages first, and ask the user only as a last resort.

**D7, ask a lecturer for a שעת קבלה: built and committed (2026-12-23).** `lib/yedion/ask.ts`, `lib/yedion/askNote.ts`, `entrypoints/dashboard/Ask.tsx`. One press beside a course reads the course page's two form fields, opens the college's form in a new tab and fills in a ready Hebrew message. The user presses the site's own "ביצוע"; the extension never sends. The text is used once and dropped after 15 minutes. Only the date the form was opened is saved. Checked on the real site up to the filled-in form: right lecturer, text in place, course code not saved. Left: one real request by the user.

**After D7: D5, search and a new grade alert.** Designed, not started. Search runs locally over the names from `core_courseformat_get_state` (one call per course: name, section, link), plus a short fixed list of מידע-נט screens. The alert covers Moodle assignments and quizzes only, and needs two calls per course, so it may run only a few times a day, not in the 30-minute refresh. Grades in מידע-נט and in message board posts can't be watched in the background. Then D6 (study tools).

**Closing the DoD gaps first (user, 2026-12-23), before D5.** The checklist with proof is in [DOD.md](DOD.md). Still open, all waiting for a date or for the user: a real reminder, badge and overdue item, a browser restart, and one real שעת קבלה request.

**Lesson from these checks:** the site fills in the home page's lessons about a second after loading. The mock had them ready from the start, so every test passed while nothing was read. Mocks must copy the real page's timing, not only its markup.

**Browser checks by Claude (2026-12-23):** `node tools/browser.mjs --window-position=1540,60` opens a Chromium window with the extension (the position matters on the user's three screens). Rules are in CLAUDE.md. Results:
- Dashboard with real data works: all 9 courses, grades with maximums, 8 grade posts, nothing "not checked".
- Math midterm: no grade as a number anywhere. Not on the course page, not in its posts, and the grades list in מידע-נט shows a status for every course, no numbers yet. The score can be worked out from the two files: form number in the notebook, then that row in the sheet.
- Both files download from the site's own buttons, and the downloads are in `private/downloads/`. The dashboard's two buttons are still not tried on the real site.
- The tests page shows its table only after pressing "ביצוע". The hint in the Tests card doesn't say so.
- The quiz that shows 90 without a maximum is correct: the lecturer doesn't let students review it, so its page shows no grade at all.
- D7: the route is known, see MILESTONES.md.

**Small fixes, part of the test score step:** mention "ביצוע" in the Tests hint; leave out posts where "עם ציון" is only part of an exercise's name.

## Waiting for the user
1. The tabs were looked at and are fine (2026-12-24).
2. Manual checks for M7 (listed above).

**Before the repo is ever shared or pushed:** commit `c48db9d` has a real lecturer's name in a browser test. It was replaced later,
but the history still has it.

## Run it
```
npm install
npm run build      # then load .output/chrome-mv3 in chrome://extensions
npm test           # unit tests
npm run test:e2e   # real Chromium against a mock Moodle (first: npx playwright install chromium --no-shell)
```
From Windows, load `\\wsl.localhost\Ubuntu-24.04\home\<you>\Projects\moodle-extension\.output\chrome-mv3`. After each build, click the reload arrow on the extension's card.

## Where things are
| File | Job |
|---|---|
| `lib/moodle/moodleClient.ts` | Session, AJAX calls, retry, paging, typed errors |
| `lib/moodle/items.ts` | Moodle events to clean items; grouping and time left |
| `lib/moodle/refresh.ts` | One full refresh, saved to `storage.local` |
| `lib/alerts.ts` | Icon number and reminders |
| `lib/settings.ts`, `lib/moodle/moodleUrl.ts` | Address, permission, reminders on/off |
| `entrypoints/background.ts` | Decides when to refresh |
| `entrypoints/popup/`, `entrypoints/options/` | The two pages |
| `tests/e2e/mockMoodle.ts` | Fake Moodle built from the fixtures |
| `tools/` | Console scripts the user runs on the real site |
| `docs/` | Plan, feature map and this handoff |
| `private/` | Raw captures from the real sites (git-ignored) |

## Things that are easy to get wrong
- מידע-נט: `innerText` misses the text of the grade cards. Use `textContent`. Tests, grades and exams show their data only after "ביצוע".
- The timeline feed hides finished work, so it is the only homework source. The calendar view brings finished work back.
- The feed also returns Zoom meetings.
- Overdue with `actionable: false` appears to mean submissions are closed, not that the work was submitted.
- API errors come back as HTTP 200 with `error: true`.
- A logged-out request redirects to the college login. `redirect: 'manual'` is what lets us recognize it.
- Raw events contain the live session key in `editurl`. Never store raw events.
- Calls send `nosessionupdate=true`, so background refreshes don't keep the login alive.
- A settings change during a refresh must trigger a second run (`updateAfterChange`). The browser tests caught this bug.
- Per-course grade pages fail in courses that hide the gradebook, and the grades overview is empty. Colman's grades are in מידע-נט.
- Only forums named הודעות or Announcements are opened for grade posts (all 8 boards on the real site are called לוח הודעות). Single-discussion and blog forums show whole posts on their main page, and Moodle doesn't tell students the forum type. Grade posts hold other students' data, so never open them.
- Moodle pages mix single and double quotes in their HTML. Read attributes with `attribute()` in `moodleClient.ts`. Public pages such as `/help.php` show the site's real format without a login.
- The captures in `private/` hold personal data. The folder is git-ignored; keep it that way.

## Decisions by the user
- Closed overdue work is collapsed. Zoom has its own section. One reminder, 3 days before.
- No Grades link.
- Strong model for planning and reviews, Sonnet for code, ponytail review after each piece of work.

## Not built
Language switch, course filter, choice of refresh interval and reminder time, tests against a real local Moodle.
