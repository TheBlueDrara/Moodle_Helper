# Ideas for a better UI (2026-12-24)

Two reviews of 30 pictures with real data (0.14.0): `ux-expert`, who knows the history, and a second one with fresh eyes who tried five everyday tasks.

**Five tasks as a new student:** what to do next: easy. Anything new: easy to notice, slow to find. Next lesson: slow, no hour. My grade: slow. Last week's file: stuck.

The user chose **all of them** (2026-12-24). They are built in three steps.

| # | Idea | Who | Size | Version |
|---|---|---|---|---|
| 1 | Top line: the hour of the next lesson and exam; the task opens its own Moodle page | Both | Small | 0.15.0, done |
| 2 | Messages: today's events first, then new ones; a clearer "חדש" mark; "היום" on the tab | Both | Medium | 0.16.0, done |
| 3 | Grades: no green tick on every grade (50 looks like 100) | Both | Small | 0.15.0, done |
| 4 | Exams: date and time in bold; "no room yet" once instead of on every row | `ux-expert` | Small | 0.15.0, done |
| 5 | Files: the whole line opens a course; column titles only when there are rows | Both | Small | 0.15.0, done |
| 6 | A "הגדרות" button: today there is no visible way there | Fresh eyes | Small | 0.15.0, done |
| 7 | Clear names instead of "עוד מטלות", which means two different things in two tabs | Fresh eyes | Small | 0.15.0, done |
| 8 | Popup and panel: a shorter Zoom row, without the course name twice | `ux-expert` | Small | 0.15.0, done |
| 9 | Search: results in the course colours, the file list hidden meanwhile | Both | Medium | 0.16.0, done |
| 10 | Grades: buttons הכול / ציונים / מבחנים קרובים above the list | Fresh eyes | Medium | 0.16.0, done |
| 11 | Files: "נוספו לאחרונה", by the day the extension first saw a file. Starts empty | Fresh eyes | Large | 0.17.0, done |
| 12 | Popup and panel: the next lesson and exam too | `ux-expert` | Medium | 0.17.0, done |

**Limits to keep:** the hour is never cut, the task title is; an exam's hour only when it is known; the calculated score must still look different from an official grade;
the "no room" message may move but not disappear; a file's first-seen day is never called its upload date.

**Not taken:** showing "הסתרה" only under the mouse. It is easy to miss, and was decided before (0.11.0).

**Don't touch:** the five tabs, one colour per course, the tasks tab, the folds with counts, the honest notices, the short popup.

**Fixed at once (0.14.1):** in a narrow window, a second lesson on the same day showed its time beside the first lesson's room.

**Not looked at:** late or urgent tasks, loading, logged out, a lesson happening now, a filled study pack, dark mode at 400 px.
