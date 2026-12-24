# Task list

The one list of what is being done and what comes next, kept by the `project-manager` agent. Details are in the linked files, history in [HANDOFF.md](HANDOFF.md).

## Now

- **0.20.0** One-press sending and "פניה למרצה": [D7-SEND.md](D7-SEND.md)

## Next (approved by the user, in this order)

1. **0.21.0** Changes you can't miss: features 1, 2 and 4 below. Plan: [CHANGES.md](CHANGES.md)
2. **0.22.0** The look, part 1: ideas 1 to 10, with 9 (a). Plan: [LOOK-1.md](LOOK-1.md)
3. **0.23.0** The look, part 2: ideas 11 (arrow and soft opening), 12, 13, 14, 16, 17. Plan: [LOOK-2.md](LOOK-2.md)
4. **0.24.0** Files as cards: idea 15, and the closing line of idea 11. Alone, so that it can be undone alone. Plan: [LOOK-2.md](LOOK-2.md)
5. **0.25.0** Own tasks: feature 3. Plan: [OWN-TASKS.md](OWN-TASKS.md)
6. **0.26.0** One course at a time: feature 5. Plan: [ONE-COURSE.md](ONE-COURSE.md)
7. **0.27.0** One scale of text sizes and spacings: idea 18, last because every screen must be looked at again
8. **1.0.0** After a restart of the user's Chrome, one calendar import and one real request, and `ponytail:ponytail-audit`

The last two plans were written from the code of 0.19.0: read them again against the code, and let `ux-expert` decide their open points, before the coding. Exact values for the look: [LOOK-VALUES.md](LOOK-VALUES.md).

All 18 ideas were approved on 2026-12-24 ("yes, build all the ideas"). For idea 9 this means (a), one line per exam, as recommended to the user.
Idea 14 replaces the thin top line.

## Waiting for the user
- The first real שעת קבלה request. Best with 0.20.0, so that one request also tests "שליחה"; sooner if the user needs it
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

- None yet. The next ones come after 0.20.0.
