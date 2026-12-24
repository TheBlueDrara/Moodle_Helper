# Changes you can't miss (0.21.0)

Features 1, 2 and 4 of the project manager, approved by the user on 2026-12-24. No new permission, no new request to any site: everything comes from data that is already read.
Built after 0.20.0, before the first exams in early January.

## 1. "יש הודעה על שינוי" on the lesson

A post whose title is about a schedule change marks the lesson it is about, with a link to the post. In מערכת שעות, on the lesson in the top line, and in the popup and side panel.

- **Never says "cancelled" or "moved":** only the title is read, never the post. The text says that there is a message, and the link leads to it.
- **Which posts:** topic `dates` (`topicOf`), same course, and a title that is not about work or an exam (הגשה, מטלה, תרגיל, עבודה, מבחן, בחינה, בוחן, מרתון): those would mark a lesson by mistake. Nor about קבלה: a real title says "שינוי שעת הקבלה ליום חמישי 3.12", which would mark that Thursday's lesson.
- **Which day:** the title must name it. A date (reuse the reading in `lib/moodle/marathons.ts`), "היום" or "מחר" counted from the day of posting, or a weekday ("יום שלישי", "יום ג'"):
  the first such day from the day of posting on, within a week. A title with two days marks both; a weekday beside a date ("ליום חמישי 3.12") is that date, not a second day. No day, or a post without a posting time where one is needed: no mark, the message stays in הודעות as today.
- **Which lessons:** every lesson of that course on that day that is not over. A lesson without a matched course is never marked.
- A pure function in `lib/`, used by `buildTabs`, so that all screens agree. The popup reads the posts from the saved `tracker` and does not load anything new.
- The titles are as old as the last opening of the dashboard. The absence of a mark must never read as "no change".

## 2. What changed in the exam dates

After an exam page is read, each exam that differs from the older list says what changed: a new room, another room, another date or hour.

- Compared in `entrypoints/yedion.ts`, before `keep()` overwrites the older list. Saved on the exam itself as `was: { start, timed, room, at }`, `at` being when the change was found.
- **Match:** course, type and sitting. If that is not unique in either list, no comparison. An unreadable page is never a change. The first reading has nothing to compare with.
- A second update without a change keeps `was`. A further change replaces it. Shown for 14 days, then left out. Back to the old value: the mark goes.
- Only a room added ("טרם נקבע" before): "new room". A date that moved: the old date, clearly the old one.
- An exam that is gone from the page is not reported as cancelled; it is simply no longer listed, as today.
- The reminder needs nothing: its key holds the date, so a moved exam is announced again.

## 4. Reminder before the last day to appeal

- `tests[].appealBy`, as a new kind in `lib/alerts.ts`, with the days the user already chose and the same switch.
- Only for a test with a numeric grade or with files, and only while the day is ahead. The day counts until its end in Israel.
- Key `appeal:<end of the day in ms>:<test key>`: `sendReminders` reads the second part as the deadline. `openReminder` opens `#tests/grades`.
- Says the course, the test, the last day and when מידע-נט was read. Never opens or touches the appeal button. `disconnectYedion` already deletes the tests; without access no reminder, as with exams.
- The settings text about reminders must mention it.

## Texts and places (`ux-expert`, 2026-12-24)

**1. Lesson**

- `יש הודעה על שינוי`: a link, `pill warn`, underlined, to the post in a new tab; `title` is the post's title, `aria-label` adds it. Several posts: the newest.
- Timetable: the lesson's last line, after the room and "מתקיים עכשיו", as wide as its text; at 400 px a line of its own under the room. Also in "שיעורים נוספים", whose summary carries the text (not a link) when a marked lesson is folded in.
- Top line: a link of its own beside the lesson's link, as the late mark, `יש הודעה` with the full `aria-label`. This survives the three cards.
- Popup and panel: the full link on its own line under the card, outside the card's link, also when only a Zoom meeting shows.
- Bottom of מערכת שעות, once: `הסימון "יש הודעה על שינוי" נקבע לפי כותרת ההודעה בלבד. כדאי לבדוק גם בלשונית הודעות.`

**2. Exam**

- `pill warn`: `התאריך שונה`, `השעה שונתה` (hour only), `החדר שונה` (replaced or removed). `pill plain`: `נקבע חדר`, `נקבעה שעה` (the first one).
- In the row, both views: a date or hour label under the current date and time left, a room label under "מיקום:". Under it, quiet and never bold: `לפני השינוי: יום ג׳, 5 בינו׳ 16:00`. Not for a first room or hour.
- A removed room shows "מיקום: טרם נקבע" on its row, also when the line about no rooms hides the others. The fold "מועדי מבחנים נוספים" gets `יש שינוי` when it holds a changed exam.
- Top line, popup, panel: one label inside the existing link, no old value; date before hour before room; nothing for a first room or hour.

**4. Appeal**

- Title `היום האחרון לערעור: מחר · יום ה׳, 7 בינו׳`. Message: course · test · sitting, then `לפי מידע-נט מ: ‹date›. ייתכן שהתאריך השתנה.` Never the grade: others may see a notification.
- Settings: `תזכורת לפני מועד הגשה, מבחן או סוף הזמן לערעור`, and the hint `התאריך האחרון לערעור מתעדכן רק כשפותחים את דף המבחנים במידע-נט.`

## The real saved data (looked at 2026-12-24, 21:36)

- Of 50 posts, 3 have the topic `dates`. By the rules above exactly one would have marked a lesson, rightly: "תזכורת - היום לא מתקיים שיעור בזום אלא שיעור מוקלט". The other two are about a test and about office hours.
- The 14 exams are unique by course, type and sitting, so they can be compared.
- None of the 8 tests has a last day to appeal yet. Feature 4 can be proven only on the mock until one appears; the user must be told.

## Checks

- Unit: every rule above with a wrong twin (another course, "הארכת הגשה ליום שלישי", posted last week, two exams with one key, unreadable page, same update twice, appeal day today and yesterday).
- Browser: the mark and its link in the timetable and the popup; an exam moved between two readings on the mock.
- Real data, look only: list the real titles of the topic `dates` and see which lessons they would mark. Any wrong mark is a must.
- `ux-expert` before (texts and places) and after (pictures).
