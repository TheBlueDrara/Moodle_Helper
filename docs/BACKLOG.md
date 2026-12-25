# Task list

The one list of what is being done and what comes next, kept by the `project-manager` agent. Details are in the linked files, history in [HANDOFF.md](HANDOFF.md).

## Now

- **0.28.0** A new tab הקלטות: every recording by course, one line per lesson, with links to the recording in Moodle (user, 2026-12-25). Downloads of video and sound wait for the college's answer. Plan: [VIDEO.md](VIDEO.md)

## Next (approved by the user, in this order)

1. **0.29.0** Own tasks: feature 3. Plan: [OWN-TASKS.md](OWN-TASKS.md)
2. **0.30.0** One course at a time: feature 5. Plan: [ONE-COURSE.md](ONE-COURSE.md)
3. **0.31.0** One scale of text sizes and spacings: idea 18, last because every screen must be looked at again
4. **1.0.0** After a restart of the user's Chrome, one calendar import and one real request, and `ponytail:ponytail-audit`

The designs of own tasks and one course were decided on 2026-12-25, after the cards; they are in their plans. Exact values for the look: [LOOK-VALUES.md](LOOK-VALUES.md).

All 18 ideas were approved on 2026-12-24 ("yes, build all the ideas"). For idea 9 this means (a), one line per exam, as recommended to the user.
Idea 14 replaces the thin top line.

## Waiting for the user
- Is one course at a time (0.30.0) still wanted, now that a course opens on a press? If yes, the smaller version in [ONE-COURSE.md](ONE-COURSE.md). Without an answer it is built, because it is approved
- Downloads of recordings: the video server only serves Moodle's own page. May students download? Ask the college; until then the tab has links only ([VIDEO.md](VIDEO.md))
- The first real שעת קבלה request. With the newest version, so that it also tests "שליחה"
- A restart of their own Chrome: does everything still work?
- "טעינת מועדי המבחנים" in their own Chrome (0.18.0), also when not logged in to מידע-נט
- One real import of the calendar file
- A look at the side panel: is the name shown above it?
- Seen by itself in their Chrome: the notification for a new grade, the homework reminder, the late homework mark, the icon number, the exam reminder of 2 January

## Waiting for something else
- Final grades: until מידע-נט shows the first number. Look again after the January exams
- GitHub checks: until the repo is on GitHub. Before any push, a lecturer's name must be removed from the history (needs the user's yes)

## The five features (approved by the user, 2026-12-24)

1. **"יש הודעה על שינוי" on the lesson itself** (small to medium): timetable, popup and top of the dashboard, with a link to the message. Never "cancelled", because only the title is read.
   Data: `posts` of the topic `dates` and `lessons`, both read today. Strict match: same course, and the title names the day or says היום / מחר, counted from the posting day.
2. **What changed in the exam dates** (small): "new room" or "moved from ... to ..." after an update. Data: `exams`, compared before `keep()` in `entrypoints/yedion.ts` overwrites it.
   Match by course, type and sitting. An unreadable page is never a change.
3. **Own tasks** (medium): a title, a course and a date, in the same list, reminder and icon number. New data in `storage.local`, lost when the extension is removed.
4. **A reminder before the last day to appeal** (small): `tests[].appealBy`, shown today. Says how old the reading is. Never touches the appeal button.
5. **One course at a time** (medium): all tabs show one course until "כל הקורסים". Not saved, very visible, and late work of other courses still shows.

## Ideas (not approved, the user picks)

- The project manager brings up to three.
