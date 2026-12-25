# Definition of Done: checklist with proof

"Real" means checked on the real Moodle or מידע-נט with the user's data. "Test" means only automated tests against the mock sites. A line is done only when it was seen on the real site, or when that can't be done safely and a test covers it.

**1.0.0 was released on 2026-12-25** by the user's decision, with the lines marked Open and Built not yet tried for real.

Last full run: 2026-12-24 (0.17.0, and the file buttons in 0.17.1), by Claude in the test window (`tools/browser.mjs`), unless it says "user". Lines about v1 were last tried on 2026-12-23.

## v1

| Line | Status | Proof |
| --- | --- | --- |
| Homework with course, date, time left, sorted | Done | Real: the popup matches Moodle's own calendar. The one extra item there is a quiz the user has finished |
| Overdue items flagged | Done | Real homework with the clock moved an hour past the deadline: its own heading and a red mark |
| Quick links | Done | Real: all five open. "Courses" lands on the Moodle home page, because Colman redirects it |
| Links per course | Done | Real (user) |
| Normal login, no password | Done | Real. The code has no password field or storage |
| Unit and browser tests | Done | 444 unit, 20 browser. Coverage 2026-12-24, 0.10.1 (unit tests only): 95% of all lines, 98% of `moodleClient` (goal 80%) |
| First run and permission prompt | Done | Real (user) |
| Logged out, session expiry, many items, cookies blocked | Done | Test |
| Badge correct and clears | Done | Real homework with a moved clock: empty 49 hours before, 1 at 47 hours. By the real clock: 1 from 26 December 23:59 until מטלה 8 is submitted |
| Reminder 3 days before | Done | Real homework with a moved clock: sent once at 72 hours, not again. The first one by the real clock is due about 25 December 23:59 |
| Refresh after a browser restart | Done | A clean Chromium profile, 2026-12-25: closed and opened again, the 30-minute alarm is there. Not watched for the full 30 minutes, and not in the user's own Chrome |
| Permission removed: clear message | Done | Real: popup and dashboard say so and link to settings, which gives it back |
| Long mixed Hebrew and English names, right to left | Done | Test screenshots, and real names on the real site |
| Dark mode | Done | Real |

## Dashboard (v2)

| Line | Status | Proof |
| --- | --- | --- |
| Assignment status and grades (D1) | Done | Real (user) |
| Exam dates with one button (0.18.0) | Done | Real: the emptied list came back the same, 14 rows, in 4.2 seconds; update works too. Login case: mock only |
| Tests list, both file buttons | Done | User, 0.17.1: work in their Chrome. Real, 0.17.1: one press downloads the file, also with no מידע-נט tab open (4.6 seconds). Login case: mock only. The files are identical to the ones from the site's own buttons |
| Test score from the sheet | Done | Real: right result through the form |
| What's new, Seen, Undo | Done | Real: 36 changes, cleared, brought back, still clear after a reload; a new grade was marked on 2026-12-24. Moved deadline: test only |
| What's next: lessons, task, exam | Done | Real. Found and fixed here: the site fills in the lessons a second after loading, so none were read |
| Marathons | Done | Real: right date, opens the right post |
| Exam reminder | Done | Real exam plan with a moved clock: sent 3 days before. By the real clock: 2 January 2027 |
| Exam calculator | Done | Real window |
| Big tabs, all nine courses in one list | Done | Real: four tabs, nine rows with short names, Back works. Found and fixed here: a finished quiz was counted as open. Warnings on every tab: test only |
| Ask for a שעת קבלה (D7) | **Open** | 0.20.0. Mock: one press on "שליחה" sends once, and nothing after any change. Real: filled in and cancelled from the dashboard, course code not saved. Never sent for real: the exit needs one request by the user |
| Search by name (D5) | Done | Real, 2026-12-24: seven searches over the real courses gave the expected items, מידע-נט screens are found, and logged out it says so |
| New grade alert (D5) | **Open** | Test only. A grade was published on 2026-12-24 and the dashboard marked it; whether the user's Chrome showed the notification is not known yet |
| Calendar file (D6) | **Open** | Real: a file with 13 exams and 2 deadlines equals the saved exam plan and homework list, and passes an independent format check. Not yet imported into a calendar |
| Column titles, one file per line (0.10.1) | Done | Real: titles line up with every row in all tabs and stay in view, every file has its own line. The user's opinion is open |
| Timetable names every course (0.10.1) | Done | Real: 6 courses with lessons and 3 named without. The "not loaded" message and lessons arriving without a reload: test only |
| "פתיחת מידע-נט" leads to the lessons | Done | Real (user, 2026-12-24): after logging in, the lessons appeared in their own Chrome |
| Study pack (D6) | Done | Real: star, note, reload, remove, failed save |
| Files open directly (0.10.2) | Done | Real: a syllabus PDF, a reading list and a Zoom recording each open in one window |
| Filter by course (0.14.0) | Done | Real: not shown on the real short list. On a longer list made of the real courses: filters, counts, clears |
| How often to check Moodle (0.14.0) | Done | Real: the alarm follows 15, 180 and 30 minutes |
| Side panel (0.13.0) | Done | Real: opens from the popup, same 5 rows as the popup, times move after a minute. Refresh by itself after 35 minutes, logged-out notice: test only |
| Choose the reminder time (0.12.0) | Done | Real: the setting changes which deadlines are announced. The second reminder after choosing fewer days: test only |
| Hide a file, show hidden ones (0.11.0) | Done | Real: hide, reload, tick, undo. Failed save and starring a hidden file: test only |
| Hours in the top line, plain grades, rooms said once, list names, settings button, short Zoom titles (0.15.0) | Done | Real: hours and links right, one line about rooms, nothing cut at 1440, 1000 and 400. A late task in the top line: test only |
| Today's and new messages first (0.16.0) | Done | Real: today's marathon first, "היום" on the tab. Order kept after "seen": test only, so that the user's own marks stay |
| Search by course, filters for grades and exams (0.16.0) | Done | Real: results by course, the list comes back as it was, Enter opens nothing, right rows in each filter |
| Recently added files (0.17.0) | Done | Real: the update alone marks nothing; two files taken out of the saved list came back as found today, and one really new file was found too. The 14 days: test only |
| Next lesson and exam in the popup and side panel (0.17.0) | Done | Real: homework first, a lesson with its Zoom in one row, room and hour whole at 360 and 320. Lesson start, end and midnight: test only |
| Clean install from the zip | Done | 1.0.0 in an empty browser: settings open, no site access, no web requests, no errors |
| Load the exam dates with one press (0.18.0) | Done | Real: the same 14 exams came back in 4 seconds, dashboard in front. The login case: test only |
| The look, part 2 (0.23.0) | Done | Real data at three widths; every state of the cards on the mock; waits for the user's opinion |
| Files as cards (0.24.0) | Done | Nine real courses at three widths; order and place kept while the tab is open (tests) |
| "רענון" loads everything (0.24.0) | Done | Real course: one press brought the file added that day. The update of an open page by itself: only with a test clock |
| A days filter in every tab (0.25.0) | Done | Every choice in every tab on the real courses; the rules in tests |
| Courses as cards in four tabs (0.26.0) | Done | Every tab and view on the real courses, wide and 400 px: nothing moves on opening, saved data unchanged |
| Exam calendar in מערכת שעות (0.27.0) | Done | All 13 real exams in their weekday's column, at 1440, 780 and 400 px; the day rules in tests, clock changes included |
| Recordings tab, links only (0.28.0) | Done | 93 lessons of six real courses, each with a date and a link, also with a search that Moodle remembered; three courses really have none |
| Own tasks (0.29.0) | Done | Tests, and one test task in the real window: listed, counted, in the popup, ticked, deleted; other saved data unchanged. A real reminder was not waited for |
| Class files as one ZIP or loose, folders (0.35.0) | Done | User: "the download and drag works" (0.34.0). Real folders read. Unit tests for the ZIP |
| Zoom on Sunday lessons (0.38.0) | Done | Real: both Sunday lessons got the right link. The Zoom page itself was not opened |
| Timetable by semester (0.39.0) | Done | Real: 19 lessons, 8 and 11, two overlaps, as in the college's list. The login case: mock only |
| Hand in homework (0.30.0) | Built | Tests with the mock; on the real site the panel was opened only, nothing was sent. The first real hand-in is the user's. The AI question is open |
| Download a recording in full (0.31.0) | Done | Tests with a mock video server that refuses strangers; the user on the real site: "it works well" |
| A copy under 200 MB, and sound only (0.32.0) | Built | Tests, with the sound compared byte for byte; a real lesson of 442 MB became 166 MB in my window. The first one by the button is the user's |
| The look, part 1 (0.22.0) | Done | Real courses in light, dark and at 400 px; contrast calculated; waits for the user's opinion |
| Changes you can't miss (0.21.0) | **Open** | Mock: lesson mark, exam change and appeal reminder. Real: no wrong mark on 49 messages; the first right one waits for a real change |
| Filter messages by date (0.19.0) | Done | Real: counts for every choice, kept between tabs, one press back to all, nothing marked as seen |
| Final grades | Waiting | No number exists in מידע-נט yet |

## Not in the DoD, not done

- English interface: dropped, the extension is always in Hebrew (user, 2026-12-24).
