# Is the MVP sturdy? (2026-12-25)

**All of it is built:** S1 and S7 in 1.1.0, the rest in 1.2.0. Checked again on 1.2.0: 362 damages, 726 page loads, none blank or stuck on "loading". About 100 show the "משהו השתבש בתצוגה" screen, whose button puts them right. The one exception is a damaged Moodle address, which leads to the settings.

User: "go over the whole mvp so far and be ambitious and check if all features are built sturdy and wont bug out in the small changes and that the UI is built for easy usage by the user".

## How it was checked (1.0.0)

- **Damaged saved data:** a copy of the real data in a throw-away browser without network, one field removed, emptied or replaced at a time. 339 damages, each opened in the dashboard and the popup.
- **Changed pages:** the readers of מידע-נט and Moodle, given pages with small changes: another date style, a column more, columns in another order, one more wrapper, new row markup.
- **Real screens:** 13 dashboard views at 1440 and 400 px, popup, settings and versions, with the real data: no errors, nothing too wide. The accessibility check (axe) found one thing, S6.

## What holds

- New, moved or reordered columns, extra spaces, and renamed headers (they read right, or say "unreadable").
- Moodle's failures: each course fails alone, older messages and files stay, and every load ends with an answer.
- The background worker: every job has a catch, so no reminder depends on another job.

## What does not, and the fix

| # | Found | Fix |
|---|---|---|
| S1, done in 1.1.0 | **A date style that changes empties the exams**, the lessons too, and the empty list replaces the good one. The dashboard says "none" and exam reminders stop. The same when the rows of the tests or exams get one more wrapper | A full row whose date is written but not understood, or a table with rows of which none was read, is `unreadable`. The saved list then stays, with the notice that exists already |
| S2 | **About 100 of 678 damages break the page**: blank, or loading forever, and it stays so. Today's data is fine; the risk is a later version that saves another shape | One safety net around the dashboard and the popup: "משהו השתבש בתצוגה", and a button that deletes only what can be loaded again, then reloads. Never the own tasks, notes, stars, hidden files, scores, settings or sent requests |
| S3 | **One odd item fails the whole homework list** (no course, no address, no duration) | Those three may be missing. An item without a course is still shown |
| S4 | A course that can't be read loses its saved homework and grades until it works again, though its messages stay | Keep the older ones, with the warning that exists |
| S5 | New row markup on a message board reads as "no messages" | A page with links to messages and no readable row is "not checked" |
| S6 | Exam calendar: the spoken name of a link differs from its text | The same words in both |
| S7, done in 1.1.0 | **Found on the real data: a wrong "late".** Moodle's list holds one assignment twice (18 December and 1 January, both open). The dashboard keeps the right date; the popup, the number on the icon and the reminders do not | One shared rule for all of them, the dashboard's: the nearest date still ahead, else the latest |


## Easier to use (`ux-expert`, whole product, 2026-12-25)

Good and not to be touched: the three top cards, one colour per course, course cards, honest warnings, sending only after a clear press.

| # | Change |
|---|---|
| U1 | **Which site is fresh.** Header: `Moodle עודכן עכשיו`, `Moodle עודכן לפני…`. Every מידע-נט foot: `נקרא ממידע-נט: <date>. לא מתעדכן לבד.` with its update button beside it, also under "הכול" |
| U2 | **After the first install,** on top of the settings: `✓ Moodle מחובר.`, main button `פתיחת הדף המלא`, and `חיבור מידע-נט` with `לשיעורים, למבחנים ולציונים`. Until it is connected, the מידע-נט card stands before the reminders. `setupNeeded`: `נשאר רק לאשר גישה ל-Moodle.` when only the access is missing |
| U3 | **Without מידע-נט,** the exam card's place says `מבחנים ושיעורים יופיעו כאן אחרי חיבור מידע-נט ←` (to `#week`); the same quiet line in the popup |
| U4 | **Hand in from the top task card:** `הגשה`, styled like the Zoom link, to the course's open card. Only for Moodle assignments |
| U5 | **Popup order:** late, today, 7 days, next lesson and exam, later, closed |
| U6 | **Popup words:** `פתיחת הדף המלא`; Moodle's messages link is `הודעות פרטיות` |
| U7 | `#posts/help` has no date filter |
| U8 | Files: `הרשימה עודכנה` and `עדכון הרשימה` only when the list failed or is over a day old. Search label: `חיפוש קובץ, או מסך במידע-נט` |
| U9 | Tests: without the lines `testsOnlyGrades` and `testsOnlyExams`; `averageHint` only under "ציונים"; no numbers in the filter chips. Timetable: the chip `מבחנים` becomes `לוח מבחנים` |
| U10 | 400 px: the Zoom link beside the course name, the task in one line |
| U11 | `סימון הכול כנצפה` is a quiet button. No heavy frame around a guide's title |
| Later | The lessons view by day, like "לפי סמסטר". It changes a familiar screen, so the user saw a picture first (25 December). Now built as 1.3.0: docs/BY-DAY.md |
