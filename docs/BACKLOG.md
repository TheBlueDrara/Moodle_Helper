# Task list

The one list of what is being done and what comes next, kept by the `project-manager` agent. Details are in the linked files, history in [HANDOFF.md](HANDOFF.md).

## Now

- **0.35.0** (user, 2026-12-25): several class files as one ZIP, folders too, and a short visual help page with real NotebookLM pictures. Plan: [DOWNLOADS.md](DOWNLOADS.md). **Done 2026-12-25;** left: the user's screenshots of NotebookLM for steps 3 and 4.
- **0.36.0** (user, 2026-12-25): friendlier texts where data is empty, everywhere: "add devault values to emptry data that are nicer and more informatice than not loaded or missing". An empty place says what will be there and the next step. It never says "none" when the extension only doesn't know. **Done 2026-12-25.**
- **0.37.0** (user, 2026-12-25): the messages tab goes last, with its number of new ones, and a new help tab lists all guides as blocks, with new guides for each tab and topic. Plan: [HELP-TAB.md](HELP-TAB.md). **Done 2026-12-25.**
- **0.38.0** (user, 2026-12-25): a Zoom link on Sunday lessons, no "שיעורים נוספים", a שעת קבלה button that is easy to find, and cards for courses with nothing instead of the grey line under the list. Plan: [WEEK-ZOOM.md](WEEK-ZOOM.md). **Done 2026-12-25.**
- **0.39.0** (user, 2026-12-25): next semester's timetable and courses. The screen was found and semester ב is published. Plan: [SEMESTER.md](SEMESTER.md). **Done 2026-12-25.**

## Next (approved by the user, in this order)

1. **1.1.0, completes the MVP. Done 2026-12-25, except the NotebookLM pictures** (user, 2026-12-25, about these three: "this should be part of mvp"). 1.0.0 went out without them.
   - **Final grades** from מידע-נט: "רשימת ציונים", all years with one press. The college's own word is shown ("טרם", "זכוי"), and a number once there is one. Never an average of our own.
   - **Extra questions at hand-in** (AI, name): the panel shows any standard extra field of the task's form with Moodle's own words. Nothing is chosen beforehand; the name is filled in and can be changed. The real form with the AI question was never seen.
   - **NotebookLM guide:** real pictures for steps 3 and 4: later (user, 2026-12-25). The shots are listed in DOWNLOADS.md.
2. **1.2.0, sturdy and easy. Done 2026-12-25** (user, 2026-12-25: "check if all features are built sturdy ... and that the UI is built for easy usage"). Found and planned in [STURDY.md](STURDY.md): S2 to S6 and U1 to U11 (S1 and S7 went into 1.1.0), and S10 of [SECURITY.md](SECURITY.md); S8 and S9 were dropped by the user.
3. **1.3.0, lessons by day. Done 2026-12-25.** The user saw a picture first. Plan: [BY-DAY.md](BY-DAY.md).
4. **1.3.2, safety stop at hand-in. Done 2026-12-26.**
5. **1.4.0**, done 2026-12-26 (user, 2026-12-26, with pictures): tests announced only in Moodle, in the exam calendar ([MOODLE-TESTS.md](MOODLE-TESTS.md)), real NotebookLM pictures in the guide.
6. **1.5.0**, done 2026-12-26, first real hand-in is the user's (user, 2026-12-25 and 26): the AI declaration in the hand-in panel ([DECLARATION.md](DECLARATION.md)).
7. **1.6.0**, done 2026-12-26 (user, 2026-12-26: "option for dark mode on or off"): light, dark or as the computer, for all pages ([THEME.md](THEME.md)).
8. **1.7.0**, built 2026-12-26, merged 2026-12-29 (user, 2026-12-26), branch `feature/download-all-files`: separate files save every type, also Excel, with a note for those NotebookLM does not take ([DOWNLOADS.md](DOWNLOADS.md)).
9. **1.8.0**, built 2026-12-26, merged 2026-12-29 (user, 2026-12-26), branch `feature/download-course-recordings`: all the recordings of a course in one go, choosing which ones and the quality, with a note that it takes long ([VIDEO.md](VIDEO.md)).
10. **1.9.0**, built 2026-12-27, merged 2026-12-29 (user, 2026-12-27, with a picture of "ההקלטה ארוכה מדי להקטנה": "need to somehow solve this"), branch `feature/split-long-recordings` on top of 1.8.0: a very long lesson is made smaller in two or more parts, each under 200 MB ([VIDEO.md](VIDEO.md)).
11. **1.9.1**, built 2026-12-29, merged 2026-12-29 (user, 2026-12-29: "yes, fix the sound only bug"), branch `fix/stuck-conversion` on top of 1.9.0: a conversion that goes silent starts again once ([VIDEO.md](VIDEO.md)).
12. **1.9.2**, built 2026-12-29, merged 2026-12-29, branch `fix/ask-as-typed` on top of 1.9.1: the שעת קבלה message is written as typing does it ([D7-SEND.md](D7-SEND.md), last section).
13. **2.0.0**, built and merged 2026-12-29, branch `feature/restyle`: the new look by the 30 style rules ([PLANNED.md](PLANNED.md), item 4).
14. **2.0.1**, built 2026-12-29 (user, with a picture of "הקורסים שלי": "this you can delete", "the pop more minimal"), branch `feature/smaller-popup`, waits for the user's yes: the popup without the course list.

Exact values for the look: [LOOK-VALUES.md](LOOK-VALUES.md).

All 18 ideas were approved on 2026-12-24 ("yes, build all the ideas"). For idea 9 this means (a), one line per exam, as recommended to the user.
Idea 14 replaces the thin top line.

## Waiting for the user
- What the lecturer saw of the שעת קבלה request ("מסר"), and how it was sent ([D7-SEND.md](D7-SEND.md), last section)
- The first press on a lesson's Zoom link that joins the meeting (1.6.1)
- The first real hand-in, also of a task with the college's declaration (1.5.0)
- A look at the side panel: is the name shown above it?
- Seen by itself in their Chrome: the notification for a new grade, the homework reminder, the late homework mark, the icon number, the exam reminder of 2 January
- Ask the college whether class files may be put in NotebookLM
- Dropped: the Chrome Web Store (user, 2026-12-25: "we wont place the moodle hlper on the store"). [STORE.md](STORE.md) stays as a record

## Waiting for something else
- Final grades: until מידע-נט shows the first number. Look again after the January exams

## The five features (approved by the user, 2026-12-24)

1. **"יש הודעה על שינוי" on the lesson itself** (small to medium): timetable, popup and top of the dashboard, with a link to the message. Never "cancelled", because only the title is read.
   Data: `posts` of the topic `dates` and `lessons`, both read today. Strict match: same course, and the title names the day or says היום / מחר, counted from the posting day.
2. **What changed in the exam dates** (small): "new room" or "moved from ... to ..." after an update. Data: `exams`, compared before `keep()` in `entrypoints/yedion.ts` overwrites it.
   Match by course, type and sitting. An unreadable page is never a change.
3. **Own tasks**, done in 0.29.0 (medium): a title, a course and a date, in the same list, reminder and icon number. New data in `storage.local`, lost when the extension is removed.
4. **A reminder before the last day to appeal** (small): `tests[].appealBy`, shown today. Says how old the reading is. Never touches the appeal button.
5. **Dropped by the user on 2026-12-25, not to be built:** one course at a time. A course now opens on a press, which does most of it. It was: all tabs show one course until "כל הקורסים". Not saved, very visible, and late work of other courses still shows.

## Planned, not started

What the user wants next is in [PLANNED.md](PLANNED.md).

## Ideas (not approved, the user picks)

- The project manager brings up to three.
