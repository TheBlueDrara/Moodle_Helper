# Handoff: Moodle Helper

State on 2026-12-23. Rules for working here are in [CLAUDE.md](../CLAUDE.md); the full plan is in [MILESTONES.md](MILESTONES.md).

## What it is
A Chrome extension for Colman's Moodle (https://moodle.colman.ac.il). It uses the browser's normal login and never sees the password.

Working today:
- Popup with open homework: course, due date, time left. Groups: overdue but still open, today, next 7 days, later, and a collapsed "submissions closed" section.
- Next Zoom meeting, quick links with unread counts, and the course list.
- Refresh every 30 minutes, a number on the icon, and one reminder 3 days before a deadline (can be turned off).
- Hebrew and English, following Chrome's language. Light and dark mode.

## Status
| Milestone | State |
|---|---|
| M0–M6 | Done, and used on the real site by the user |
| v2 dashboard | D1 to D3 done. D4 is next, see "In progress" |
| M7 testing | Browser tests done. Manual checks left, see below |
| Moodle recon | Done. Results and feature ideas are in [FEATURES.md](FEATURES.md) |
| מידע-נט recon | Done, including the exam plan and the timetable (2026-12-23) |
| M8 packaging | Not started (README, zip, CI) |

**Done and committed (`c48db9d`, 2026-12-23):** dashboard with assignments and grades (D1), Tests section from מידע-נט, grade posts, all 9 courses, new look, sorted folders. Checked on the real site.

**Done in the commit after it (2026-12-23), checked on the real Moodle:**
- **Test score from the files:** `lib/yedion/score.ts`, `entrypoints/dashboard/Score.tsx`. Limit: a sheet is matched by course code only, so another test's sheet of the same course would be accepted.
- **What's new:** `lib/moodle/changes.ts`, `entrypoints/dashboard/WhatsNew.tsx`. New files, posts, grades and moved deadlines since the last "Seen". Moodle gives no date for files.
- **What's next, with marathons:** `lib/next.ts`, `entrypoints/dashboard/WhatsNext.tsx`, `lib/yedion/schedule.ts`, `lib/moodle/marathons.ts`. Lessons and exams are saved when the user opens those מידע-נט pages. The readers were checked on the real pages. Not checked there: lessons and exams inside the card, because the test window has no מידע-נט permission (only the user can approve Chrome's prompt).

**In progress (approved by the user, 2026-12-23): D4.** Designed, next to build: exam reminders (one, 3 days before, same setting as homework) and the "What do I need in the exam?" calculator (nothing stored). No final grades view until the first number appears on the grades list, and no calculated average: only a line that points to מידע-נט's own "ציון ממוצע" screen. Then D5 to D7.

**Test window:** after `chrome.runtime.reload()` the unpacked extension stays off unless Developer mode is on in that profile. It is on now (own profile of `tools/browser.mjs`, not the user's Chrome).

The user asked (2026-12-23) to keep going step by step without stopping, ask only real questions, and commit at the end with a summary.

**State of the code (2026-12-23, 22:00):** all checks pass (193 unit, 14 browser tests), and the production build is up to date.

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

**In the plan (user, 2026-12-23): D7, ask a lecturer for a שעת קבלה from the dashboard.** Not started. The route is known: the college's form behind "פניה למרצה".

**Browser checks by Claude (2026-12-23):** `node tools/browser.mjs --window-position=1540,60` opens a Chromium window with the extension (the position matters on the user's three screens). Rules are in CLAUDE.md. Results:
- Dashboard with real data works: all 9 courses, grades with maximums, 8 grade posts, nothing "not checked".
- Math midterm: no grade as a number anywhere. Not on the course page, not in its posts, and the grades list in מידע-נט shows a status for every course, no numbers yet. The score can be worked out from the two files: form number in the notebook, then that row in the sheet.
- Both files download from the site's own buttons, and the downloads are in `private/downloads/`. The dashboard's two buttons are still not tried on the real site.
- The tests page shows its table only after pressing "ביצוע". The hint in the Tests card doesn't say so.
- The quiz that shows 90 without a maximum is correct: the lecturer doesn't let students review it, so its page shows no grade at all.
- D7: the route is known, see MILESTONES.md.

**Small fixes, part of the test score step:** mention "ביצוע" in the Tests hint; leave out posts where "עם ציון" is only part of an exercise's name.

## Waiting for the user
1. Try the dashboard's two file buttons in their own Chrome.
2. Manual checks for M7 (listed above).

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
