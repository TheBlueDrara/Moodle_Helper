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
| M7 testing | Browser tests done. Manual checks left, see below |
| Moodle recon | Done. Results and feature ideas are in [FEATURES.md](FEATURES.md) |
| מידע-נט recon | Done, except the exam plan result (needed for D4) |
| M8 packaging | Not started (README, zip, CI) |

**Tests section works on the real site** (user's screenshot, 2026-12-23): 8 tests from 6 courses, with both file buttons on מבחן אמצע 1. It had been empty only because the tests page was not opened after connecting. The two file buttons are not confirmed yet.
The math grade is not a number on that page ("פתיחת מחברות סריקה"). The user's guide said it is in a post on the course's לוח הודעות, so the dashboard links to such posts (Grade posts card). Checked later: the math course has no such post. First real run of the Grade posts card (18:43): all 8 courses that have a forum came back "not checked". Cause: Colman's Moodle writes `<body id='...'>` with single quotes and the code accepted only double quotes. Fixed, and the test pages now copy the real format. The user's check showed every course's board is called לוח הודעות (the math board has 8 posts), so the name rule is right. The fix works on the real site: 8 posts from 3 courses. The math post is not among them. Two hits are not grades ("תרגיל 1 עם ציון" is an exercise's name): filter those out.
**User request (2026-12-23):** show all courses on the dashboard. Before, courses without assignments were only in a collapsed list at the bottom. Built and reviewed by `ux-expert`, in the same build: linked course headings, an open card for courses without assignments, and a list instead of a paragraph for "not checked" courses. The new look was approved ("way better").
One quiz shows "90" without its maximum: its page format is unknown.

**Next:** D1 is done and committed (checked on the real site 2026-12-23). The Tests section from מידע-נט is built and reviewed (`lib/yedion/yedion.ts`, `lib/yedion/yedionAccess.ts`, `entrypoints/yedion.ts`, `entrypoints/dashboard/Tests.tsx`), not committed, waiting for a try on the real page. The first styling step and the folder sorting are done, not committed. The fixes from the second `ux-expert` review and the grade-post links (D2, `entrypoints/dashboard/GradePosts.tsx`) are built and code-reviewed, not committed, and not yet tried on the real site. The third `ux-expert` review found nothing that must be fixed. All checks pass (131 unit, 10 browser tests) and the production build in `.output/` has everything (2026-12-23). Skipped: a one-row dashboard header at 400px in English. Next: the user's try on the real site, then the rest of D2. The user's ideas and the paths from their guide (2026-12-23) are in FEATURES.md and spread over D2 to D6.

**Manual checks left (M7):** real badge and overdue item when one exists, alarm after a Chrome restart, revoked permission, long mixed-language names, dark mode. The first real reminder is expected late on 25 December 2026.

## Recon so far
Results are in [FEATURES.md](FEATURES.md). Raw output goes in `private/`, which is git-ignored.

| Script | Covers | State |
|---|---|---|
| `tools/m0-discovery.js` | Homework feed, error shapes | Done |
| `tools/recon.js` | Moodle calls, course contents, main pages | Done |
| `tools/moodle-deep-recon.js` | Moodle in depth: every course and activity type, grade and status columns, changes, Zoom and video pages, older years | Done. 9 courses and 50 pages, no errors |
| `tools/yedion-recon.js` | מידע-נט menu and viewing pages | Done: 8 pages and 4 query results. To get the exam plan, add `HADPASAT_TOCHNIT_BEHINOT` to `QUERY_PROGRAMS` and run again |

Rules for every recon script: the user runs it, it asks before opening pages, never submits forms, saves structure instead of values, and is reviewed before use.

The user asked (2026-12-23) that Claude gets site data itself. Pages behind the login can't be reached from here, so use captures, Moodle's source and public pages first, and ask the user only as a last resort.

**New in the plan (user, 2026-12-23): D7, ask a lecturer for a שעת קבלה from the dashboard.** Not started. First check which route works ("פניה למרצה" or a Moodle message), without sending anything.

**Browser checks by Claude (2026-12-23):** `node tools/browser.mjs --window-position=1540,60` opens a Chromium window with the extension (the position matters on the user's three screens). Rules are in CLAUDE.md. Results:
- Dashboard with real data works: all 9 courses, grades with maximums, 8 grade posts, nothing "not checked".
- Math midterm: no grade as a number anywhere. Not on the course page, not in its posts, and the grades list in מידע-נט is empty for this semester. The score can be worked out from the two files: form number in the notebook, then that row in the sheet.
- Both files download from the site's own buttons, and the downloads are in `private/downloads/`. The dashboard's two buttons are still not tried on the real site.
- The tests page shows its table only after pressing "ביצוע". The hint in the Tests card doesn't say so.
- The quiz that shows 90 without a maximum is correct: the lecturer doesn't let students review it, so its page shows no grade at all.
- D7: the route is known, see MILESTONES.md.

**Small fixes to do:** mention "ביצוע" in the Tests hint; leave out posts where "עם ציון" is only part of an exercise's name.

**Next (approved 2026-12-23):** test score from the files, then the rest of D2, then D3 with marathons.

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
