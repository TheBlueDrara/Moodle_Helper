# Task list

The one list of what is being done and what comes next, kept by the `project-manager` agent. Details are in the linked files, history in [HANDOFF.md](HANDOFF.md).

## Now

- **0.30.0** Hand in homework from the extension: choose a file beside the task and upload it to Moodle, sent only by the student's own press (user, 2026-12-25). Plan: [SUBMIT.md](SUBMIT.md)

## Next (approved by the user, in this order)

1. **0.31.0** One scale of text sizes and spacings: idea 18, last because every screen must be looked at again
2. **0.32.0** Send class files to a chosen NotebookLM notebook, only on a press (user, 2026-12-25). Recordings wait for the college. Plan: [NOTEBOOK.md](NOTEBOOK.md)
3. **1.0.0** After a restart of the user's Chrome, one calendar import and one real request, and `ponytail:ponytail-audit`
4. **After 1.0.0** Prepare for the Chrome Web Store: privacy policy, texts, pictures with invented data, a new name (user, 2026-12-25). Nothing is uploaded or published by Claude. Plan: [STORE.md](STORE.md)

Exact values for the look: [LOOK-VALUES.md](LOOK-VALUES.md).

All 18 ideas were approved on 2026-12-24 ("yes, build all the ideas"). For idea 9 this means (a), one line per exam, as recommended to the user.
Idea 14 replaces the thin top line.

## Waiting for the user
- Downloads of recordings: the video server only serves Moodle's own page. May students download? Ask the college; until then the tab has links only ([VIDEO.md](VIDEO.md))
- The first real שעת קבלה request. With the newest version, so that it also tests "שליחה"
- A restart of their own Chrome: does everything still work?
- "טעינת מועדי המבחנים" in their own Chrome (0.18.0), also when not logged in to מידע-נט
- One real import of the calendar file
- A look at the side panel: is the name shown above it?
- Seen by itself in their Chrome: the notification for a new grade, the homework reminder, the late homework mark, the icon number, the exam reminder of 2 January
- For 0.32.0, later and with help: a free Google Cloud project with a personal Google account. And ask the college whether class files may be put in NotebookLM
- For the store, not urgent: ask the college whether other students may use the extension ([STORE.md](STORE.md))

## Waiting for something else
- Final grades: until מידע-נט shows the first number. Look again after the January exams
- GitHub checks: until the repo is on GitHub. Before any push, a lecturer's name must be removed from the history (needs the user's yes)

## The five features (approved by the user, 2026-12-24)

1. **"יש הודעה על שינוי" on the lesson itself** (small to medium): timetable, popup and top of the dashboard, with a link to the message. Never "cancelled", because only the title is read.
   Data: `posts` of the topic `dates` and `lessons`, both read today. Strict match: same course, and the title names the day or says היום / מחר, counted from the posting day.
2. **What changed in the exam dates** (small): "new room" or "moved from ... to ..." after an update. Data: `exams`, compared before `keep()` in `entrypoints/yedion.ts` overwrites it.
   Match by course, type and sitting. An unreadable page is never a change.
3. **Own tasks**, done in 0.29.0 (medium): a title, a course and a date, in the same list, reminder and icon number. New data in `storage.local`, lost when the extension is removed.
4. **A reminder before the last day to appeal** (small): `tests[].appealBy`, shown today. Says how old the reading is. Never touches the appeal button.
5. **Dropped by the user on 2026-12-25, not to be built:** one course at a time. A course now opens on a press, which does most of it. It was: all tabs show one course until "כל הקורסים". Not saved, very visible, and late work of other courses still shows.

## Ideas (not approved, the user picks)

- The project manager brings up to three.
