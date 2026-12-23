# Feature map

What Colman's systems offer a student, from the recon on 2026-12-22, and what we could build on it.
No personal data here. The raw files are git-ignored.

## Moodle: what exists
The 2027 site has nine courses for this user. Older years are separate sites (`/2024/`, `/2025/`, `/2026/`).

| Data | Works? | How to read it |
|---|---|---|
| Open homework, Zoom meetings | Yes, in use | `core_calendar_get_action_events_by_timesort` |
| Every activity in a course, with section and link | Yes | `core_courseformat_get_state` (returns JSON as text) |
| Assignments: due date, submission status | Yes | `core_courseformat_get_overview_information`, `modname: assign` |
| Assignment and quiz grades | **Yes, confirmed for both.** Missing in courses that show no grades | Same call, column key `ציונים`. Can be a number, empty, or text |
| Completion state per activity | In some courses | Same call, `completion` column |
| What changed in a course since a date | Yes: files, settings, discussions, grades, submissions | `core_course_get_updates_since` |
| Notifications with text | Yes. Colman sends "course content updated" | `message_popup_get_popup_notifications` |
| Recently opened items and courses | Yes | `block_recentlyaccesseditems_get_recent_items`, `core_course_get_recent_courses` |
| Lecturer and group per course | Yes, extra fields in the course list | `contact1..7`, `group1..3` (group text includes day and hours) |
| Zoom list per course | Page only | `/mod/zoom/index.php?id=`: title, start, length |
| Zoom recordings | Page only | `/mod/zoom/recordings.php?id=<activity>`: date, link, viewing password |
| Course videos | Page only. Six of nine courses have them | `/blocks/video/videoslist.php?courseid=`: name, length, owner, date (10 per page) |
| Calendar export (iCal) | Form works in the browser, not tried | `/calendar/export.php` |
| Private messages | List available | `core_message_get_conversations` |
| Older years (`/2024/` to `/2026/`) | Each asks for its own login | |
| Gradebook | Empty for this user | Colman keeps grades in מידע-נט |
| Learning plans | Turned off | |

Activity types in use: files, folders, pages, links, assignments, quizzes, questionnaires, forums, Zoom, external tools (LTI), SCORM, H5P.

### Deep recon (2026-12-22): 9 courses, 50 pages, no errors
- **Submission status** is a plain text: "הוגש למתן ציון" (submitted) or "טרם הוגש" (not submitted). Only these two were seen; others can exist, so show unknown texts as they are.
- **Due dates** come as a timestamp (`duedate` column, type humandate) for assignments, and for quizzes in some courses.
- **Assignments:** 25 in 3 courses. **Quizzes:** 9 in 2 courses.
- **Column sets differ per course.** Read columns by key and expect any of them to be missing.
- **Changes in the last 30 days:** 7 of 9 courses had some. `core_course_get_updates_since` gives activity IDs and areas (`contentfiles`, `configuration`, `discussions`, `grades`, `gradeitems`, `submissions`, `attempts`, `questions`, `completion`). Names come from `core_courseformat_get_state`. For "What's new", use `contentfiles`, `discussions` and `grades`; the rest is noise or the user's own actions.
- Asking for `resource` returns every kind of material (files, folders, links, pages) in one call.
- Completion tracking is used in only two courses, so a progress bar would be empty elsewhere.

Notes for whoever builds on this:
- The overview call gives a grade without its maximum ("8", really 8 / 10; user, 2026-12-22). No allowed call has the maximum. It is only on the activity page: `8&nbsp;/&nbsp;10` for assignments, `80.00/100.00` (or `80.00 / 100.00` while attempts are left) in a heading for quizzes. Opening that page can mark an activity as done, so skip activities with a `completionview` rule.
- Three regular courses, including the math course, have no assignments or quizzes in Moodle. Their test grades are not in Moodle activities; look in מידע-נט (grade list, exam scans).
- One overview call is needed per course and activity type, so fetch it rarely (for example when the popup opens, or a few times a day), not in every 30-minute refresh.
- `/my/courses.php` and `/mod/forum/index.php` redirect to another page.
- The mobile web service is on, but using it needs a long-lived token. We don't need it, and storing one would weaken our privacy promise.

## מידע-נט (Yedion): what we know
`https://wwwi.colman.ac.il/yedion/fireflyweb.aspx`, from the public login page and scripts only.

- A separate system with its own login: ID number plus password, or a one-time code. The Moodle login does not carry over as far as we can see.
- No API like Moodle's. Every page is a form POST with a program name (`PRGNAME`) and `ARGUMENTS`, and comes back as HTML.
- The login is a session cookie, so it probably ends when Chrome closes. How long it lasts is unknown.
- It sits behind Imperva bot protection. Reading pages the user has open is fine. Automatic background visits could get the user blocked, so we should not do them.
- The pages hold ID numbers, grades and payments.

**Rules if we build on it:** never handle its password or codes, read only, only pages the user opened, keep data in the browser, and ask for access to this second site separately.

### Results (2026-12-22): 51 menu entries, 8 pages and 4 query results, no blocking
| Page | What we know |
|---|---|
| Home | Next classes (date, hours, course with lecturer, room) and college messages (date, title). Built from `div.row` / `div.col` inside `.TimeTable_tbl` and `.messages_tbl`. Readable as soon as the user logs in |
| רשימת ציונים | After "ביצוע": one card per course (`div.Father` > `div.Box_ph.card`, 11 seen), grouped by semester headings. No table. Card texts were not saved, so where the grade sits is still to be read in D4 |
| ציון ממוצע | After "ביצוע" with the default department: no table, form or repeated block. Either empty or plain text; check in D4 |
| רשימת מערכת שעות | After "ביצוע": `div.Table.WithSearch` with `div.row` / `div.col`. Columns: semester, course code, course name, type, lecturer, credits, weekly hours, day and hours, room, subject code, and three more |
| לוח מערכת שעות | After "ביצוע": the same kind of grid, hours by day (Sunday to Friday) |
| יומן אישי | Weekly calendar. Offers a calendar file and an Excel file. Also lets the user add personal events |
| הודעות | Full messages, on the same page as delete buttons. Read only the titles from the home page instead |
| תוכנית בחינות והגשות | A form: year, semester, מועד. Its button runs `HADPASAT_TOCHNIT_BEHINOT` ("print exam plan"), which the script does not run, so the result is **not seen yet** |
| הצגת בחינות - מעבדה | Opened: empty |
| הצגת מחברות - בחינה | **Where test grades are** (user's screenshot, 2026-12-23). One row per test: course code and name, lecturer, type (for example "מבחן אמצע 1"), מועד, last appeal date, grade, "שאלון ופתרון לבחינה", "מחברת בחינה", appeal. The grade column can hold a status instead ("טרם", "פתיחת מחברות סריקה"). A test with results has two buttons. Together they give the scanned notebook and an Excel list of grades by notebook ID (user). Button programs **not seen yet** |
| שעות קבלה מרצים | Not opened. Looks like a viewing page |

Forms carry an ID number and a token in hidden fields. Never read or save those.

**Still missing:** the exam plan result. Needed only for D4.

## Candidate features
| # | Feature | Value | Effort | Risk |
|---|---|---|---|---|
| 1 | **Assignment tracker:** every assignment per course with status (not submitted, submitted) and grade | High | Medium | Low, after confirming the grade field |
| 2 | **What's new:** new files, posts and grades since the last look, per course | High | Medium | Low |
| 3 | **New grade alert** for Moodle assignments and quizzes | High | Small, after 1 | Low |
| 4 | **Search** across all files and activities in all courses | High | Medium | Low |
| 5 | **Timetable with rooms** from the מידע-נט home page, with Moodle Zoom links | High | Medium | Updates only when the user visits מידע-נט |
| 6 | **Course card:** lecturer, group, latest Zoom recordings and videos | High | Medium | Recordings are read from pages, so a Moodle update can break them |
| 7 | **Notification text** in the popup | Medium | Small | Low |
| 8 | **Full-page dashboard** next to the small popup, needed once 1, 2 and 4 exist | High | Medium | Low |
| 9 | **Final grades and average** from מידע-נט | High | Unknown | Page layout can change; only while logged in |
| 10 | **Exam dates** from מידע-נט, with reminders | High | Unknown | Same as 9 |

The draft order is in MILESTONES.md, under "v2".
