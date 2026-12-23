# Moodle Helper — Chrome extension (Colman)

Context handed over from an earlier Claude Code session (Windows, 2026-12-22). Read HANDOFF.md for the current state and MILESTONES.md for the full plan and research.

## Goal / DoD (v1)
Chrome MV3 extension for **https://moodle.colman.ac.il** that:
1. Shows a report of open homework: course name, due date, time remaining, sorted by deadline, overdue flagged.
2. Gives quick links to main Moodle functions (dashboard, courses, calendar, messages, notifications, per-course assignments).
3. Works with the user's normal browser login. **Never store or ask for the Moodle password.**
4. Unit + E2E tests pass, manual checklist (M7) run on the real site.

## Key decisions (from research)
- Colman login is SSO (NetIQ gateway + SAML "משתמש מכללה"), so no username/password or /login/token.php flows.
- Data source: Moodle AJAX `POST /lib/ajax/service.php?sesskey=…` using the existing session cookie.
  Main call: `core_calendar_get_action_events_by_timesort` (paged via `aftereventid=lastid`).
  Also: `core_course_get_enrolled_courses_by_timeline_classification`, unread counts, `core_session_time_remaining`.
- sesskey: fetch `/my/` and regex `"sesskey":"…"`, or `chrome.scripting.executeScript({world:'MAIN'})` → `M.cfg.sesskey`.
- Fallback if SW fetch loses cookies (3rd-party cookie blocking): run the fetch inside an open Moodle tab.
- Stack: WXT + TypeScript + Preact, zod, Vitest, Playwright (unpacked extension), moodlehq/moodle-docker for a local test Moodle.
- Hebrew/RTL first, English toggle. No telemetry, minimal permissions (optional host permission for one origin).

## Environment
- Project lives in WSL: `~/Projects/moodle-extension`. Node v26 LTS via nvm (WSL).
- Raw Moodle data has personal info: keep it out of git (see .gitignore). Commit only anonymized fixtures under `tests/fixtures/`.

## How we work
- **Models:** plan, write milestones and review with a strong model (Opus 5.6 or Fable), in the main session.
  Write code with Sonnet to save tokens: hand the finished plan to the `coder` agent (`.claude/agents/coder.md`).
  The user asked for this, so no need to ask before using that agent. Tiny edits (a few lines) can be done directly.
- **Give `coder` a complete task:** goal, files, exact behavior, edge cases, tests to add. It starts with no context.
- **Review with ponytail:** when code for a milestone or feature is finished, run the `ponytail:ponytail-review` skill
  on the changes, in the main session. Fix every "Must fix" and "Should fix", rerun the checks, then report to the user.
  Before a release, also run `ponytail:ponytail-audit` on the whole repo.
- **Checks:** `npm run compile`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run format:check`, `npm run build`.
- **Commits:** only when the user says so.
- Keep HANDOFF.md, MILESTONES.md and the status below up to date after each milestone.

## Status
- [x] Research + MILESTONES.md
- [x] **M0:** discovery done 2026-12-22. Findings are in MILESTONES.md; anonymized fixtures are in `tests/fixtures/`.
      The raw `moodle-m0-discovery.json` in the project root is git-ignored: never commit it.
- [x] **M1:** skeleton built and loaded in the user's Chrome.
- [x] **M2:** settings page works with Chrome's real permission prompt.
- [x] **M3 + M4:** fetching (`lib/moodleClient.ts`, `lib/refresh.ts`) and popup list (`entrypoints/popup/Report.tsx`) work on the real site (user checked 2026-12-22).
      Service-worker `fetch` gets the login cookies (user tested 2026-12-22), so the open-tab fallback and the `scripting` permission were dropped.
- [x] **M5:** quick links, unread counts and course list (`entrypoints/popup/Links.tsx`), checked on the real site.
- [x] **M6:** 30-minute refresh, badge and 3-day reminder (`lib/alerts.ts`, `entrypoints/background.ts`), checked in Chrome.
      Moodle calls send `nosessionupdate=true` so the refresh does not extend the login.
- [ ] **M7:** browser tests done (`tests/e2e/`, mock Moodle). Remaining: a few manual checks, listed in MILESTONES.md.
- [x] **Moodle recon:** done 2026-12-22. Results and candidate features are in FEATURES.md.
- [x] **מידע-נט recon:** grades, timetable and board mapped (FEATURES.md). The exam plan result is still missing; needed only for D4.
- [x] **Deep Moodle recon:** done 2026-12-22, results in FEATURES.md.
- [ ] **v2 dashboard:** D1 (`entrypoints/dashboard/`, `lib/tracker.ts`) done, checked on the real site 2026-12-23. Next: Tests section from מידע-נט (user's choice), then the rest. D2 to D5 are in MILESTONES.md.
- No Grades link (user's decision, 2026-12-22): Colman keeps grades in מידע-נט, and the Moodle grades page is empty.
- Commands: `npm run dev`, `npm run build`, `npm test`, `npm run lint`, `npm run compile`, `npm run format`.
- Direction (user, 2026-12-22): combine Moodle and מידע-נט in one place.
- User choices (2026-12-22): closed overdue work in a collapsed section, Zoom meetings in their own section, one reminder 3 days before a deadline.
- Timesort hides completed items (user confirmed with a finished quiz), so it is the only homework source needed.
