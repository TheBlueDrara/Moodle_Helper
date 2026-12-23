# Handoff: Moodle Helper

State on 2026-12-22. Rules for working here are in [CLAUDE.md](CLAUDE.md); the full plan is in [MILESTONES.md](MILESTONES.md).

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

**Next:** D1 is built, reviewed and tested against the mock Moodle, but not committed. The user compares three courses with Moodle, then D2.

**Manual checks left (M7):** real badge and overdue item when one exists, alarm after a Chrome restart, revoked permission, long mixed-language names, dark mode. The first real reminder is expected late on 25 December 2026.

## Recon so far
Results are in [FEATURES.md](FEATURES.md). Raw output stays in the project root and is git-ignored.

| Script | Covers | State |
|---|---|---|
| `tools/m0-discovery.js` | Homework feed, error shapes | Done |
| `tools/recon.js` | Moodle calls, course contents, main pages | Done |
| `tools/moodle-deep-recon.js` | Moodle in depth: every course and activity type, grade and status columns, changes, Zoom and video pages, older years | Done. 9 courses and 50 pages, no errors |
| `tools/yedion-recon.js` | מידע-נט menu and viewing pages | Done: 8 pages and 4 query results. To get the exam plan, add `HADPASAT_TOCHNIT_BEHINOT` to `QUERY_PROGRAMS` and run again |

Rules for every recon script: the user runs it, it asks before opening pages, never submits forms, saves structure instead of values, and is reviewed before use.

## Waiting for the user
1. D1: status and grades looked right on the real site, but maximum grades were missing. Check again after the fix.
2. Run `tools/yedion-recon.js` on בחינות / הצגת מחברות - בחינה and press Cancel. It shows how the two buttons per test work. The user wants both linked per test in the dashboard (2026-12-23).
3. Say whether to commit D1.
4. Manual checks for M7 (listed above).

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
| `lib/moodleClient.ts` | Session, AJAX calls, retry, paging, typed errors |
| `lib/items.ts` | Moodle events to clean items; grouping and time left |
| `lib/refresh.ts` | One full refresh, saved to `storage.local` |
| `lib/alerts.ts` | Icon number and reminders |
| `lib/settings.ts`, `lib/moodleUrl.ts` | Address, permission, reminders on/off |
| `entrypoints/background.ts` | Decides when to refresh |
| `entrypoints/popup/`, `entrypoints/options/` | The two pages |
| `tests/e2e/mockMoodle.ts` | Fake Moodle built from the fixtures |
| `tools/` | Console scripts the user runs on the real site |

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
- `moodle-m0-discovery.json`, `moodle-recon.json` and `yedion-recon-*.json` can hold personal data. They are git-ignored; keep it that way.

## Decisions by the user
- Closed overdue work is collapsed. Zoom has its own section. One reminder, 3 days before.
- No Grades link.
- Strong model for planning and reviews, Sonnet for code, ponytail review after each piece of work.

## Not built
Language switch, course filter, choice of refresh interval and reminder time, tests against a real local Moodle.
