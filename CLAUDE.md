# Moodle Helper — Chrome extension (Colman)

Context handed over from an earlier Claude Code session (Windows, 2026-12-22). Read docs/HANDOFF.md for the current state and docs/MILESTONES.md for the full plan and research.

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
- The interface is always Hebrew, right to left, whatever Chrome's language is (user, 2026-12-24). Code, docs and commits stay in English.
  Moodle itself may be in English, so keep reading its English texts. No telemetry, minimal permissions (optional host permission for `*.colman.ac.il`; for sound-only downloads also `colmanstreaming.openapp.co.il`, approved by the user on 2026-12-25; downloads are built since the user decided so, as an enrolled student, for own studying: Moodle's own page makes the request, never a faked `Referer`, docs/VIDEO.md).

## Environment
- Project lives in WSL: `~/Projects/moodle-extension`. Node v26 LTS via nvm (WSL).
- Raw Moodle data has personal info: keep it out of git (see .gitignore). Commit only anonymized fixtures under `tests/fixtures/`.

## How we work
- **Models:** plan, write milestones and review with a strong model (Opus 5.6 or Fable), in the main session.
  Write code with Sonnet to save tokens: hand the finished plan to the `coder` agent (`.claude/agents/coder.md`).
  The user asked for this, so no need to ask before using that agent. Tiny edits (a few lines) can be done directly.
- **Give `coder` a complete task:** goal, files, exact behavior, edge cases, tests to add. It starts with no context.
- **Project manager** (user, 2026-12-24): the `project-manager` agent (`.claude/agents/project-manager.md`) owns `docs/BACKLOG.md`, runs the approved
  work in that order and proposes ideas. New ideas are built only after the user picks them.
- **UX/UI expert:** every change the user can see goes through the `ux-expert` agent (`.claude/agents/ux-expert.md`) twice:
  before coding, for guidance that goes into the plan, and after coding, with screenshots (Hebrew, light and dark).
  Fix every "must", and "should" unless there is a reason not to. The user asked for this (2026-12-23), so no need to ask first.
  Changes with nothing visible skip it.
- **Style rules** (user, 2026-12-29): everything the user can see follows the 30 rules in `.claude/agents/ux-expert.md`, "Style rules".
  Give them to `coder` with every plan for a visible change.
- **Help expert** (user, 2026-12-25): help pages go through the `help-expert` agent (`.claude/agents/help-expert.md`) before and after building. Short and visual, real screenshots, little text.
- **Review with ponytail:** when code for a milestone or feature is finished, run the `ponytail:ponytail-review` skill
  on the changes, in the main session. Fix every "Must fix" and "Should fix", rerun the checks, then report to the user.
  Before a release, also run `ponytail:ponytail-audit` on the whole repo.
- **Checks:** `npm run compile`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run format:check`, `npm run build`.
- **Checking the real sites** (user, 2026-12-23): Claude looks for itself, in a Chromium window with the extension (`node tools/browser.mjs`),
  instead of asking the user to run scripts. The user types the login; never ask for or read the password.
  - Move by clicking links, with a short delay (2 to 4 seconds) between steps. Don't jump to addresses. One page at a time.
  - Look only: never submit, message, start a quiz, appeal or pay. Avoid pages that Moodle marks as done when opened.
  - Downloading files and opening grade posts is allowed for these checks. Files go in `private/`. Never copy other students' data
    into notes, code or chat. The extension itself must still never fetch or save grade posts.
  - If a site shows a block page or a captcha, stop and tell the user. Don't try to get around it.
- **Branches** (user, 2026-12-26): the repository is `git@github.com:TheBlueDrara/Moodle_Helper.git`, and it is **public**.
  - Every feature or fix gets its own branch from `main`, named after it: `feature/dark-mode`, `fix/zoom-link`. Never build on `main`.
  - Commit there when a step is done and the checks pass, and push the branch.
  - Merge into `main` **only after the user confirms that it works**, then push `main` and delete the branch. Passing tests are not a confirmation.
  - Never force-push `main`. Scan for personal details before every push: what is pushed is public at once.
  - The SSH key is the one `~/.ssh/config` names for github.com. Never read or copy a private key.
- **No personal details in the repository** (user, 2026-12-25): no names, e-mail, ID or phone numbers of anyone, also not in commit authors, messages or pictures. Commit as the neutral identity in `git config --local`; scan the staged changes first.
- **Keep the folder tidy** (user, 2026-12-23): the project root holds only config files, CLAUDE.md, README and LICENSE. Notes go in `docs/`, raw captures
  from the real sites in `private/` (git-ignored, personal data), console scripts in `tools/`, code in `lib/`, `components/` and
  `entrypoints/`. Put new files in the matching folder, and leave no temporary files behind.
- Keep docs/HANDOFF.md, docs/MILESTONES.md and the status below up to date after each milestone.
- **Planned features** (user, 2026-12-27) go in docs/PLANNED.md: add and remove them there, and build one only when the user says so.
- **Every new version** gets an entry in `lib/releases.ts` (Hebrew, shown in the extension) and docs/CHANGELOG.md (English).

## Status
- [x] Research + docs/MILESTONES.md
- [x] **M0:** discovery done 2026-12-22. Findings are in docs/MILESTONES.md; anonymized fixtures are in `tests/fixtures/`.
      Raw captures are in `private/`, which is git-ignored: never commit it.
- [x] **M1:** skeleton built and loaded in the user's Chrome.
- [x] **M2:** settings page works with Chrome's real permission prompt.
- [x] **M3 + M4:** fetching (`lib/moodle/moodleClient.ts`, `lib/moodle/refresh.ts`) and popup list (`entrypoints/popup/Report.tsx`) work on the real site (user checked 2026-12-22).
      Service-worker `fetch` gets the login cookies (user tested 2026-12-22), so the open-tab fallback and the `scripting` permission were dropped.
- [x] **M5:** quick links, unread counts and course list (`entrypoints/popup/Links.tsx`), checked on the real site.
- [x] **M6:** refresh every 30 minutes (or the time the user picks), badge and reminder, 3 days before unless the user picks another time (`lib/alerts.ts`, `entrypoints/background.ts`), checked in Chrome.
      Moodle calls send `nosessionupdate=true` so the refresh does not extend the login.
- [x] **M7:** browser tests (`tests/e2e/`, mock Moodle) and the manual checklist are done, 2026-12-25.
- [x] **Moodle recon:** done 2026-12-22. Results and candidate features are in docs/FEATURES.md.
- [x] **מידע-נט recon:** grades, timetable and board mapped (docs/FEATURES.md). The exam plan result is still missing; needed only for D4.
- [x] **Deep Moodle recon:** done 2026-12-22, results in docs/FEATURES.md.
- [ ] **v2 dashboard:** D1, D2 (What's new, tests, test score from the files, grade posts) and D3 (What's next, with marathons) are done, 2026-12-23. D4 (exam reminders, calculator) is done except final grades, which wait for the first number in מידע-נט. D7 (שעת קבלה) sends with one press on "שליחה" (0.20.0, docs/D7-SEND.md); the first real request went through on 2026-12-25 (1.3.1). The dashboard has four big tabs (2026-12-23). Open gaps are in docs/DOD.md. D5 (search, new grade alert) is built, 2026-12-24; search is checked on the real courses, the grade alert waits for a new grade. D8 (five tabs, one colour per course) is approved ; done 2026-12-24, waits for the user's opinion: docs/D8-TABS.md. D6: the calendar file is built (docs/D6-CALENDAR.md), one real import by the user is open. The study pack is built (docs/D6-STUDY-PACK.md), 2026-12-24. The plan is in docs/MILESTONES.md.
- [ ] **After v2** (user, 2026-12-25; order in docs/BACKLOG.md): days filter 0.25.0, course cards in four tabs 0.26.0, the exam calendar 0.27.0, the recordings tab 0.28.0 (links only), own tasks 0.29.0 and handing in homework 0.30.0 (the first real one is the user's; its AI question is open, docs/SUBMIT.md) are done. Downloading recordings 0.31.0: full quality works (user). 0.32.0: a drop-down with a copy under 200 MB and sound only is built (docs/VIDEO.md); the first real one by the button is the user's. One scale of sizes 0.33.0 and the audit before 1.0.0 (0.33.1) are done. Class files for NotebookLM 0.34.0 are done, by download and drag, never with Google's API (user: no Google project; docs/NOTEBOOK.md), with a help page, a versions page and the MIT license. One ZIP, folders and a visual help page 0.35.0 are done (docs/DOWNLOADS.md); real NotebookLM screenshots for it are the user's. Friendlier empty states 0.36.0 are done (docs/EMPTY-STATES.md). The help tab with 12 guides 0.37.0 is done (docs/HELP-TAB.md; its pictures: `npx playwright test -c tools/helpPictures.config.ts`). Zoom on Sunday lessons and the שעת קבלה button on every tab 0.38.0 are done (docs/WEEK-ZOOM.md). The timetable by semester 0.39.0 is done (docs/SEMESTER.md). **1.0.0 is released** (user, 2026-12-25). 1.1.0 is done: course grades, Moodle's own questions at hand-in (the first real one is the user's) and the security check (docs/SECURITY.md). 1.2.0, sturdy and easy, is done (docs/STURDY.md). 1.3.0, lessons by day, is done (docs/BY-DAY.md). 1.3.2 stops a hand-in that needs the college's declaration. 1.4.0, tests announced only in Moodle, is done (docs/MOODLE-TESTS.md). 1.5.0, that declaration in the hand-in panel, is done (docs/DECLARATION.md; the first real one is the user's). 1.6.0, dark mode on, off or as the computer, is done (docs/THEME.md). 1.6.1: a lesson's Zoom link joins the meeting itself (docs/WEEK-ZOOM.md). 1.7.0, separate files of every type, is on its branch and waits for the user; 1.8.0, all recordings of a course (docs/VIDEO.md), is on its branch on top of it and waits too. 1.9.0, long lessons made smaller in parts (docs/VIDEO.md), is on its branch on top of that and waits too. 1.9.1, a stuck conversion starts again once, is on `fix/stuck-conversion` on top of that and waits too. What is planned is in docs/PLANNED.md; what waits for the user is in docs/BACKLOG.md. The Chrome Web Store is dropped (user, 2026-12-25). Tell the user once when all of it is in.
- [x] **M8:** README, zip (`npm run zip`) and 1.0.0, 2026-12-25. The repo is on GitHub since 2026-12-26, where the checks run by themselves (`.github/workflows/checks.yml`).
- No Grades link (user's decision, 2026-12-22): Colman keeps grades in מידע-נט, and the Moodle grades page is empty.
- Commands: `npm run dev`, `npm run build`, `npm test`, `npm run lint`, `npm run compile`, `npm run format`.
- Direction (user, 2026-12-22): combine Moodle and מידע-נט in one place.
- User choices (2026-12-22): closed overdue work in a collapsed section, Zoom meetings in their own section, one reminder 3 days before a deadline.
- Timesort hides completed items (user confirmed with a finished quiz), so it is the only homework source needed.
