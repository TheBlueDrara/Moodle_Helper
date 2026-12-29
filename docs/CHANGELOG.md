# Changelog

What each version added. The Hebrew list for students is in [lib/releases.ts](../lib/releases.ts) and opens in the extension from the settings. **Every new version gets an entry in both.**

Built from 22 to 25 December 2026. Before 0.9.0 nothing was numbered.

## 29 December 2026

- **2.0.1** The popup no longer lists the courses; its link "קורסים" opens them in Moodle. A long course name wraps beside its mark, not under it. The license has a button in the settings, beside the guides and the versions, instead of a box under the last version.
- **2.0.0** A new look, with nothing changed in what the screens do: plain cards with a small mark in the course's colour instead of coloured strips and tints, quiet tabs, icons instead of signs, whole task rows and lesson blocks that open their link, one page width, two columns of settings, one placeholder while loading and one form for a date with an hour. Some texts are shorter.
- **1.9.2** The שעת קבלה message is written into the college's form as typing by hand does it, a paragraph for each line instead of one with line breaks ([D7-SEND.md](D7-SEND.md), last section). A lecturer is said to have got one word only; that this was the cause is not proven. A message with "&" or "<" is no longer refused.
- **1.9.1** A smaller copy or a sound-only file that goes silent for a minute is started again by itself, once, in a new tab ([VIDEO.md](VIDEO.md)). Before, it failed and waited for a press. Why it goes silent is not known.

## 27 December 2026

- **1.9.0** A lesson too long for one file under 200 MB is made smaller in the fewest equal parts that fit, each a video of its own, with the sound copied as it is ([VIDEO.md](VIDEO.md)). Each part runs in a Moodle tab of its own. After a failure or a cancel, the next try goes on from the missing part. Not yet tried on the real site.

## 26 December 2026

- **1.8.0** All the recordings of a course, or the chosen ones, are downloaded one after another in one quality, from a button in the course's card ([VIDEO.md](VIDEO.md)). The next starts only after Chrome has the last file; one failure does not stop the rest, and a lost login pauses. Not yet tried on the real site.
- **1.7.0** Downloading separate files saves every file, also a type NotebookLM does not take (Excel) or over 200 MB, as the ZIP already did; the result lists these with the reason ([DOWNLOADS.md](DOWNLOADS.md)).
- **1.6.1** The Zoom link of a lesson joins the meeting itself (Moodle's `loadmeeting.php`) instead of opening its Moodle page ([WEEK-ZOOM.md](WEEK-ZOOM.md)). Too early, Moodle leads back to that page and says when.
- **1.6.0** Dark mode can be chosen in the settings: as the computer (the default), on or off, for all the extension's pages ([THEME.md](THEME.md)). The choice is kept on this computer and open pages follow it. Moodle's own pages do not change.
- **1.5.0** A task with the college's AI declaration and originality tick is handed in from the panel ([DECLARATION.md](DECLARATION.md)). Nothing is chosen beforehand, the declaration is sent only after the press on the sending button and before the file is saved, and if Moodle refuses it or does not answer the file is not handed in. Any other form, field or rule still leads to Moodle. Not yet tried on the real site.
- **1.4.0** Tests that only Moodle announces are in the exam calendar, and in the "next exam" card of the dashboard and the popup when earliest ([MOODLE-TESTS.md](MOODLE-TESTS.md)). They are read from the titles of board messages and of tasks and quizzes, marked with their source, and open it on Moodle; the message itself is never requested. The NotebookLM guide has real pictures.
- **1.3.2** Safety: a task with something to fill in outside Moodle's own form (the college's AI declaration and originality tick) is handed in on Moodle. Before, the extension did not see them and would have sent the file without them.

## 25 December 2026

- **1.3.1** Fixed: since 1.1.0 the contact form opened as an empty tab. The security policy allowed forms to one address, and the college redirects the form through its login server. It now allows any `*.colman.ac.il` address, and the browser test redirects like the real site.
- **1.3.0** The lessons view of the timetable tab is a section per day with that day's lessons as cards in order of time, instead of a row per course across day columns ([BY-DAY.md](BY-DAY.md)). Today and tomorrow are marked. Courses that were not found in Moodle are named once under the lessons.
- **1.2.0** Sturdier and easier ([STURDY.md](STURDY.md)). A page that cannot show its saved data says so and offers to delete only what can be loaded again. A Moodle event without a course, address or duration no longer fails the homework list. A course that fails to load keeps its older assignments, quizzes and grades, with the warning. A message board with links but no readable row is "not checked", not empty. In the exam calendar a link's spoken name holds its visible text. After the first install the settings say what to do next. "הגשה" on the next-task card. The header says "Moodle עודכן", and each מידע-נט foot says when it was read, that it does not update by itself, and has its button. The popup lists the next lesson and exam after the 7 days. Fewer words and numbers on the tests and files tabs, shorter lines in a narrow window. The Preact build plugin was dropped, which removes some of the holes `npm audit` found in build tools.
- **1.1.0** Course grades from מידע-נט on the tests tab, loaded with one press. Courses that Moodle does not have are listed under "ציונים". When handing in a file, Moodle's own standard questions (choice, list, tick, text) and the submission statement are answered in the panel; Moodle's preselected answer is ignored. Not yet tried on the real site with a form that has questions. Fixed: a task that Moodle lists with two dates was called late in the popup, on the icon and in the calendar file. Exams, lessons or tests in a changed format no longer replace the saved list with an empty one. Security: a content security policy lets the extension's own pages send data only to `*.colman.ac.il` ([SECURITY.md](SECURITY.md)).
- **1.0.0** The first full version. The same as 0.39.0, after a last review of everything added since the audit in 0.33.1. Not yet tried for real: sending a שעת קבלה request, handing in a file, importing the calendar file, and a smaller copy or sound only by the button.
- **0.39.0** The timetable tab has a view by semester: the fixed week of semester א or ב, by day, loaded from מידע-נט with one press. Overlapping lessons are marked.
- **0.38.0** Sunday and virtual lessons link to their Zoom meeting, or to the course page when which one is not certain. A button for asking a lecturer for a session is at the top of every dashboard tab, and in the popup's links. The timetable no longer folds later lessons under "שיעורים נוספים". A course with nothing on a tab gets a quiet card instead of a line at the bottom.
- **0.37.0** A help tab with twelve guides in pictures, at least one for each tab. The NotebookLM page moved into it.
- **0.36.0** Empty places say what will appear there and what to do, with one wording per case. The messages tab moved to the end. The popup no longer says there is no open homework when the list failed, is old or was never loaded.
- **0.35.0** Several class files of a course download as one ZIP (or as loose files, for NotebookLM). Folders can be downloaded with what is inside. A shorter help page with pictures.
- **0.34.0** Download several class files of a course into one folder, to drag into NotebookLM. A help page about studying with NotebookLM. A page with what each version added, this file, and the MIT license.
- **0.33.1** The dashboard redraws about three times faster. Two dashboards can each make a smaller recording at once. "ביטול" also stops a recording that is about to be saved.
- **0.33.0** One scale of text sizes and spacings on every screen.
- **0.32.0** Recordings: a smaller copy, up to 200 MB, or only the sound.
- **0.31.0** Download a lesson recording in full quality.
- **0.30.0** Hand in a homework file from the dashboard. One list per kind in each course, nothing twice. Fixed: requests to Moodle could hang after a few redirects.
- **0.29.0** Own tasks beside the homework, with a reminder, the icon number and the calendar file.
- **0.28.0** A tab with every lesson recording, by course.
- **0.27.0** An exam calendar: every exam on its day, in weeks.
- **0.26.0** Courses as cards in the homework, messages and tests tabs too.
- **0.25.0** A days filter in every tab, homework and grades too.
- **0.24.0** Class files as cards. Refresh loads the file list too.
- **0.23.0** Three cards with what comes next. Tidier settings and a clearer icon.

## 24 December 2026

- **0.22.0** A new look for the dashboard, with clearer tabs.
- **0.21.0** A mark on a lesson when a message is about a change. What changed in the exam dates. A reminder before the last day to appeal.
- **0.20.0** Send a request for office hours (שעת קבלה) with one press. "פניה למרצה" opens an empty form.
- **0.19.0** Filter messages by date. Ask before deleting.
- **0.18.0** Load the exam dates from מידע-נט with one button.
- **0.17.1** Download a test's files with one press, also when מידע-נט is not open.
- **0.17.0** Recently added files. The popup shows the next lesson and exam.
- **0.16.0** Today's and new messages first, search results by course, filters for grades and exams.
- **0.15.0** Hours in the top line, plain grades, clearer list names.
- **0.14.1** Two lessons on one day stay apart in a narrow window.
- **0.14.0** Filter by course. Choose how often to check Moodle.
- **0.13.0** The homework list can stay open in Chrome's side panel.
- **0.12.0** Choose how long before a deadline the reminder comes.
- **0.11.0** Hide files, with a tick box to show them.
- **0.10.2** Files open directly, without Moodle's in-between page.
- **0.10.1** Column titles and one file per line.
- **0.10.0** A study pack per course: starred files with notes.
- **0.9.0** The first packaged version, with everything built since 22 December: open homework with deadlines, a reminder and a number on the icon; a dashboard with tabs; test scores, exam dates and the timetable from מידע-נט; search, an alert for new grades, an exam grade calculator, a calendar file, and one colour per course.
