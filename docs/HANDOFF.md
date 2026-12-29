# Handoff: Moodle Helper

State on 2026-12-29. **Newest first: read the next block, then the older ones.** Rules for working here are in [CLAUDE.md](../CLAUDE.md); the full plan is in [MILESTONES.md](MILESTONES.md).

**29 December, last: 2.0.1 waits for the user's yes.** Branch `feature/smaller-popup`, **not merged**, in `.output/chrome-mv3`: the popup without "הקורסים שלי"; long course names wrap beside their mark; the license is a button in the settings (user, with a picture).

**29 December, 21:10: 2.0.0, the restyle, is in `main`** (user: "it works, merge 2.0.0 into main"). In `.output/chrome-mv3`. To go back: `.output/moodle-helper-1.9.2-chrome.zip`.
- **In it:** [PLANNED.md](PLANNED.md), item 4, approved from pictures. New: `components/Icon.tsx` (Lucide), `components/CourseMark.tsx`, `Skeleton` in `Page.tsx`. New help pictures.
- **Checked:** 1022 unit and 60 browser tests, `ux-expert` before and after, its 6 "must" and 7 "should" fixed. **Not checked:** the real site, forced colours, pictures of the semester view, late and Moodle-only exams, hand-in errors.
- **Known:** text in a clickable row can't be selected by dragging. Two open download questions in the recordings show two primary buttons.

**29 December, merged: everything up to 1.9.2 is in `main`** (user: "it works, merge everything into main"), with `fix/github-checks`. The merged branches are deleted, so "not merged" and "waits for the user's yes" in the blocks below are history. **Next:** the restyle by the 30 rules ([PLANNED.md](PLANNED.md), item 4), when the user says so.

**29 December, last: 1.9.2 waits for the user's yes.** Branch `fix/ask-as-typed`, on top of 1.9.1, **not merged**, in `.output/chrome-mv3`. The שעת קבלה message gets a paragraph for each line, as when typed. **Not proven to be the cause** of the one-word message: that takes a real request ([D7-SEND.md](D7-SEND.md), last section).

**29 December, later: 1.9.1 waits for the user's yes.** Branch `fix/stuck-conversion`, on top of 1.9.0, **not merged**. A sound-only file or a smaller copy that goes silent is started again once ([VIDEO.md](VIDEO.md), last section). The cause was not found. Nothing the user sees was added, so no `ux-expert`. Also new: 30 style rules from the user in `.claude/agents/ux-expert.md`, and a restyle by them for the next version ([PLANNED.md](PLANNED.md), item 4), not started.

**29 December: 1.9.0 is built into `.output/chrome-mv3`** and waits for the user's first real long recording. 1022 unit and 57 browser tests pass. To go back: `.output/moodle-helper-1.8.0-chrome.zip`.

**27 December, 21:58: new file [PLANNED.md](PLANNED.md)** with the features the user wants later (user: only plan, no code now). Memory was measured: normal, numbers are there. Seen by the user on the real site: an assignment they handed in left the list at once.

**1.9.0 waits for the user's yes (27 December, 19:52): long lessons are made smaller in parts.** Branch `feature/split-long-recordings`, on top of 1.8.0, **not merged**.
- **In it:** the end of [VIDEO.md](VIDEO.md). `partsOf` in `videoRate.ts`, the cut in `videoConvert.ts`, the loop `all()` in `JobBar.tsx`.
- **Checked:** 1022 unit tests, 57 browser tests, `ux-expert`. **Not checked:** a real long recording, a login lost in the middle of one, three parts on screen.
- **Known:** sound only sometimes stops at 100% in tests ([PLANNED.md](PLANNED.md), item 3). Older than 1.9.0. Starts again by itself since 1.9.1.
- **Seen by the user on the real site:** the "חדש" mark on a new class file works.
- **Order of merging, each after a yes:** `fix/github-checks`, 1.7.0, 1.8.0, 1.9.0, 1.9.1.

**1.8.0 waits for the user's yes (26 December, 14:41): all the recordings of a course in one go.** Branch `feature/download-course-recordings`, on top of 1.7.0, pushed, **not merged**; `.output/chrome-mv3` holds it (with 1.7.0 in it). Merge 1.7.0 first.
- **In it:** docs/VIDEO.md, last sections. The queue is in `JobBar.tsx`, `followDownload.ts` and `lib/moodle/videoQueue.ts`. A file counts only when Chrome says it is complete; tested for small and sound files too.
- **Hidden page:** Chrome stretches a hidden page's timers to a minute, so the wait for a video page looks once more before it gives up and wakes when a tab changes. The dashboard holds a lock and is not discarded during a queue.
- **Checked:** 1020 unit and 56 browser tests, `ux-expert`, clean install. **Not checked:** the real site (try two short recordings first), Chrome's "ask where to save" window, a queue of an hour, the real permission question.

**1.7.0 waits for the user's yes (26 December, 14:24): separate files save every type, also Excel.** Branch `feature/download-all-files`, pushed, **not merged**.
- **In it:** docs/DOWNLOADS.md, last two sections. Files NotebookLM does not take are saved and listed with the reason.
- **Checked:** 1013 unit and 54 browser tests, `ux-expert`, clean install. **Not checked:** a download from the real Moodle (my window's login had run out).
- **Also waiting for a yes:** branch `fix/github-checks`: browser tests on Israel's clock, checks on every branch, failed tests named. GitHub's checks pass there; on `main` two browser tests fail only because of the clock.

**On GitHub since 26 December, 13:24:** `git@github.com:TheBlueDrara/Moodle_Helper.git`, public. Before the first push the whole history was compared with the real lecturers' names and all committed pictures were looked at: nothing personal. **From now on each feature has its own branch and is merged only after the user confirms it** (CLAUDE.md, "Branches"). 1.6.1 was already on `main` and still waits for the first real press.

**1.6.1 is ready (26 December, 13:06): a lesson's Zoom link joins the meeting.** Built, committed, in `.output/chrome-mv3`; the user reloads. **Nothing is being built.**
- **Why** (user): "i want the press of the butten to take me striught to the zoom link not to the page where i find it".
- **How:** `joinUrl` in lib/zoomLink.ts turns the item's page into Moodle's own `loadmeeting.php?id=`. Colman's join form is a plain GET with only `id` (11 of 11 pages in the capture of 22 December).
- **Not checked:** a real join. The user's first press is tomorrow's law lesson, 27 December 16:00. How early Colman lets students in is not known.
- The popup showed a wrong "next Zoom" while מידע-נט was not connected in the user's Chrome; connected again it is right. Offered, not answered: the heading "לפי Moodle" without מידע-נט, and a Zoom button in the popup.

**1.6.0 is ready (26 December, 12:13): dark mode on, off or as the computer.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **In it:** docs/THEME.md. The choice is in the settings, card "תצוגה".
- **Checked:** 1012 unit and 54 browser tests, `ux-expert` (nothing to change), clean install, every tab and page on the real data in dark and back.
- **Not checked:** whether Chrome's own popup window flashes white before a dark popup.
- **Video:** the user films a demo for a NotebookLM video. The guide and script are in `private/video/` (real data, git-ignored).
- **Waits for the user:** docs/BACKLOG.md.

**1.5.0 is ready (26 December, 11:23): the college's declaration in the hand-in panel.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **In it:** docs/DECLARATION.md. Nothing is chosen for the student; the declaration goes after the upload and before the save; refused or unclear means the file is not handed in. Any other form leads to Moodle.
- **Checked:** 1010 unit and 53 browser tests, `ux-expert`, clean install. The reading of the declaration was run on a saved copy of the real page.
- **Not checked:** the finished panel on the real site (my window's Moodle login had run out), and whether the real Moodle accepts the declaration as we send it. The first real one is the user's.
- **Waits for the user:** docs/BACKLOG.md.

**1.4.0 is ready (26 December, 00:37): tests from Moodle in the exam calendar.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **In it:** docs/MOODLE-TESTS.md, and the user's real NotebookLM pictures in the guide.
- **Checked:** 965 unit and 51 browser tests, `ux-expert`, clean install. Real courses: "בוחן 2" in law is on 10 January 2027, and the next exam (5 January) is right.
- **Known limit:** only titles are read. A test named only inside a message's text is not found.

**1.3.2 is ready (26 December, 00:19): a safety stop at hand-in.** Built, committed, in `.output/chrome-mv3`; the user reloads before handing in anything.
- **Why:** the user's pictures showed the AI declaration. It is a second form that a college add-on puts above Moodle's own, with an originality tick, so the extension did not see it. It would have sent the file with neither. Now such a task leads to Moodle.
- **Checked on the real site** (nothing chosen or sent): מטלת בית 6 now says that a declaration is needed.
- **From the user today:** small and sound-only recordings work; the calendar file will not be imported ("i just want to see the calander"); the first real hand-in is planned for today.

**1.3.1 is ready (23:39): the contact form opens again.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **The bug** (user's first real try, 23:37: an empty tab, nothing sent): the policy from 1.1.0 had `form-action https://wwwi.colman.ac.il`, and Chrome applies it to redirects too. The real form goes `login.aspx` → `is.colman.ac.il/nidp`. Now `https://*.colman.ac.il:*`; the mock redirects the same way.
- **Checked on the real site:** the form's tab gets through to the college's login page.
- **The first real request went through** (user, 23:44, noted 23:45). The college's answer is a window in the form's tab: "פנייתך הועברה למרצה", the lecturer's name, a tracking number, date and time (docs/D7-SEND.md).

**1.3.0 is ready (23:24): lessons by day.** Built, committed, in `.output/chrome-mv3`; the user reloads. The user saw a picture and wrote "continue work", taken as a yes. **Nothing is being built.**
- **In it:** docs/BY-DAY.md. The lessons view has a section per day with coloured cards; later lessons are under "בהמשך"; courses not found in Moodle are named once at the bottom.
- **Checked:** 932 unit and 51 browser tests, clean install, `ux-expert` twice (nothing had to change), the real timetable at three widths. One help picture that shows the timetable was taken again.
- **Not checked:** Windows' high-contrast colours. With more than nine courses a colour repeats.
- **Waits for the user:** docs/BACKLOG.md.

**1.2.0 is ready (20:17): sturdy and easy.** Built, committed, in `.output/chrome-mv3`; the user reloads. **Everything the user asked for until then is in.**
- **In it:** docs/STURDY.md (all but "Later") and S10 of docs/SECURITY.md. After `ux-expert`: one date per line in the tests tab with a button only where it changes that date, and the "what next" card only right after Moodle was connected.
- **Checked:** 928 unit and 51 browser tests, clean install, the damaged-data test, `npm run dev` starts, all help pictures taken again. Real site: a refresh and 12 views at two widths, no errors, nothing too wide.
- **Not checked:** a real first install with Chrome's own permission question.
- **Waits for the user:** see docs/BACKLOG.md. The NotebookLM pictures: "keep this one for later".

**1.1.0 is ready (19:39): course grades, Moodle's questions at hand-in, a security check.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **In it:** docs/MVP-REST.md A and B, the wrong "late" (S7) and changed page formats (S1) of docs/STURDY.md, and the security fixes of docs/SECURITY.md (content security policy, worker answers only our own pages).
- **Checked:** 914 unit and 51 browser tests, `ux-expert`, clean install. Real site: a full refresh with the policy on, every tab, only Moodle was contacted, the popup and the icon no longer say late.
- **Also fixed:** an address that changes in the moment the dashboard starts was missed (a browser test failed about one time in 30; 60 of 60 pass now).
- **Not checked:** a real form with the AI question; pressing "טעינת ציוני הקורס" again after the policy (it worked before it, 28 rows).
- **19:49: git's history was rewritten** at the user's request, without names and e-mail addresses (docs/SECURITY.md). Commit numbers written down before that no longer exist.

**0.30.0 is ready, 25 December, 11:41: handing in a file.** Built, committed, in `.output/chrome-mv3`; the user reloads. State:
- **In it:** "הגשה" beside a Moodle task, choose a file, "הגשת הקובץ" (docs/SUBMIT.md). One homework list per card in tests and grades, and one message list per course (user: "this is twice the same"). Requests no longer hang after six redirects (`keepalive: true` in `request()`; its limit is 64 KB of sent data at a time).
- **Checked:** 779 unit and 43 browser tests, clean install, and on the real site by looking only: מטלת בית 6 offers the file field, a typed-text task and a task with a draft lead to Moodle. The real form writes its limits as text ("104857600"), which the first build refused; the mock now does the same.
- **Not checked:** a real upload and save. The first real hand-in is the user's, on a task where the file can still be replaced.
- **Open:** the AI question and the name field. Not found on the real forms looked at; the user is asked which task shows it, and whether before or after "שמירת שינויים" (docs/SUBMIT.md).

**0.31.0, step A, is ready (12:04): downloading a recording in full quality.** Built, committed, in `.output/chrome-mv3`; the user reloads and tries it, and nothing more is built before their answer (their wish).
- **Checked:** 783 unit and 44 browser tests, clean install. Real site: 93 recordings, 93 buttons, the access question shows; and apart from the button, the method itself: a click of Moodle's page got 200, the download of 442 MB began and was cancelled.
- **Not checked:** the finished button on the real site from press to saved file (Chrome's own access prompt has to be answered by the user).
- **Known limit:** the extension cannot see Chrome's downloads, so it says "Chrome אמור להתחיל להוריד". If the server answers with an error, a small error file could be saved.

**The user, 12:10: "it works well".** So the finished button is confirmed on the real site.

**0.32.0 is ready (13:28): the drop-down for recordings.** `איכות מלאה`, `מוקטן, עד 200 MB`, `רק קול`. Built, committed, in `.output/chrome-mv3`; the user reloads and tries the two new choices.
- **Checked:** 788 unit and 45 browser tests, clean install, `ux-expert`. A real lesson of 2:35 hours: 442 MB became 166 MB in 2 minutes, by the built script in my window; the second pass was tried too (docs/VIDEO.md).
- **Not checked:** the finished button on the real site for the two new choices, from press to saved file; Chrome's setting "ask where to save each file"; the 60-second watchdog.
- **Must stay open while it works:** the dashboard and the Moodle tab that it opens.

**0.33.0 is ready (14:08): one scale of text sizes and spacings** on every screen (docs/LOOK-VALUES.md, "Scale"). Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Guard:** `tests/unit/scale.test.ts` fails on a size off the scale; its four exceptions are alignments, each with its reason.
- **After `ux-expert`:** below 48rem the tabs show only the number of new things (the word is still read out), the tab bar is again 65 px at 780, settings titles are `--fs-l`, an open card's course name is bold.
- **Checked:** 794 unit and 45 browser tests (now also: a two-digit count stays inside its tab at 320, 400 and 780 px), clean install, and all six tabs with the real data at 1440, 780 and 400 px: nothing scrolls sideways.
- **Known:** at 320 px some long pages are 10 to 14% longer, because the text went from 14 to 15 px. The popup is a little longer too.

**0.33.1 is ready (14:18): the audit before 1.0.0** (`ponytail-audit`, whole repo, one student's Chrome). Nothing visible changed. Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Fixed:** (1) two dashboards making a smaller copy at once: the second waited for the first's lock and was called failed after a minute; the lock is shared now, and the browser test fails with the old one. (2) The README said the extension talks only to Moodle and מידע-נט: the video server is named now. (3) Every redraw of the dashboard made about a hundred date formatters; they are kept, and on a computer four times slower a redraw went from about 130 to about 40 ms. (4) "ביטול" while an already small recording was about to be saved did not stop the save.
- **Found nothing else to fix** in sending, handing in, reading, saving and the background job. No unused texts or styles, `npm audit` is clean.
- **Read again in full:** everything in `lib/` except `moodleUrl.ts`, `marathons.ts` and `topics.ts`; the worker, the injected scripts, and of the dashboard `App`, `HandIn`, `OwnTasks`, `Recordings`, `JobBar`, `getFile`, `getVideo`, `DateFilter`. **Not read again:** the other tabs, the popup and the CSS, which were reviewed when they were built.
- **After 0.34.0** only its own changes need a review.

**Next:** 0.34.0 class files to NotebookLM (docs/NOTEBOOK.md). 13:33: checked on the real courses that reading files marks almost nothing as done (1 of 94 has a completion setting). 

**0.34.0 is ready (17:07): class files for NotebookLM, a help page, a versions page, a license.** Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Class files:** "הורדת קבצים לשימוש ב-NotebookLM" in a course's card: choose, one press, all of them in `Moodle Helper/<course>/` in the downloads folder, a button that shows the folder (docs/NOTEBOOK.md). Google's API was dropped by the user, because it needs a Google project of one's own.
- **`help.html`** with a GIF that starts on a press, and **`releases.html`** with what each version added; both open from the settings. New version: an entry in `lib/releases.ts` and docs/CHANGELOG.md (a test checks it).
- **License:** MIT, in the name of "The Moodle Helper authors"; the user may want another name there. `public/licenses.txt` names the bundled libraries.
- **Checked:** 822 unit and 46 browser tests (real files on disk compared in name, folder and bytes), `ux-expert`, clean install. On a busy computer a browser test can hit its time limit; alone it passes.
- **Known:** when Chrome is set to ask where to save each file, it does so for every file, whatever we pass. The help page has a tip.
- **Not checked:** Chrome's real permission question and the first download right after it, the folder window, a download from the real Moodle, and dragging into NotebookLM. The first real try is the user's.
- **Real site (17:08, the user logged in):** six of the 94 real files read from the extension's page: all answer from `/pluginfile.php/` with a proper type (PDF, DOCX). Moodle sends no size beforehand, so the 200 MB check works only after reading.

**The user, 25 December: "the download and drag works".** So 0.34.0 is confirmed: the permission, the folder and dragging into NotebookLM.

**0.35.0 is ready (17:44): one ZIP, folders too, and a short help page in pictures** (docs/DOWNLOADS.md). Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Class files:** "הורדת קבצים" in a course's card. Several files become one ZIP, `Moodle Helper/<course>.zip` (`lib/zip.ts`, our own small writer); "קבצים נפרדים" gives loose files to drag, because NotebookLM takes no ZIP; a single file is saved as it is. Folders can be ticked, and what is inside comes along.
- **Help page:** four steps, a picture and one sentence each, designed and reviewed by the new `help-expert` agent (`.claude/agents/help-expert.md`, asked for by the user).
- **Checked:** 835 unit and 46 browser tests, `ux-expert`, `help-expert`, clean install. On the real site the new code read two real folders in Claude's window: four files (PDF, XLSX), Hebrew names right, and another program opened the ZIP without a fault.
- **Not checked:** the finished button on the real Moodle from press to saved ZIP, a very big ZIP.
- **The user, 17:49:** the help page is good, without the card "לפני שמעלים" and the line about recordings. Both are removed, still 0.35.0; the user reloads.
- **Open: steps 3 and 4 of the help page are drawings**, marked "איור". Waiting for three screenshots of the real NotebookLM by the user (what and how: docs/DOWNLOADS.md; sample files are in `private/help-files/`). Personal data is cut out. To swap one in: replace `public/help/step3.png`, or `step4.png` and `step4.gif`, in the shape 612:540, and take "איור" out of the alt text. Check then the words "הוספת מקורות" and "העלאת מקור", and where the files are dropped.

**0.36.0 is ready (18:10): friendlier empty states, and the messages tab last** (docs/EMPTY-STATES.md). Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Texts:** an empty place says what will be there and the next step, with one wording per case. Never loaded, really nothing, old or failed, and not decided yet stay four different things.
- **Fixed:** the popup said "אין מטלות פתוחות 🎉" also for a list that had failed or was over a day old.
- **Checked:** 838 unit and 46 browser tests ("dashboard tabs" hit its time limit once on a busy computer, passed alone, and has more time now), `ux-expert`, clean install, and five tabs with the real data in Claude's window.
- **Not checked:** a picture of "עדיין אין הקלטות" and of a college account without courses.

**0.37.0 is ready (18:34): the help tab** (docs/HELP-TAB.md). Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Tab "עזרה"** at the end ("?" on narrow windows): 12 guides as blocks, each with 3 or 4 steps, a picture and one sentence each. The list is `lib/guides.ts`, the page `entrypoints/dashboard/Help.tsx`; addresses are `#help/<guide>`. The NotebookLM guide moved in unchanged.
- **Pictures** are made by `npx playwright test -c tools/helpPictures.config.ts` after an e2e build, with invented courses, in 12 seconds. Run it again when a pictured button changes. It fails when a marked button is not visible.
- **Checked:** 841 unit and 47 browser tests, `help-expert`, every picture looked at, clean install.
- **Drawings, marked "איור":** NotebookLM (2), Google Calendar (2), the menu of מידע-נט, Chrome's toolbar. Not compared with the real screens.
- **Never tried for real, so their guides may need a change:** handing in, sending a request, importing the calendar, a smaller copy or sound only.

**0.38.0 is ready (18:52): Zoom on Sunday lessons, and a שעת קבלה button that is seen** (docs/WEEK-ZOOM.md). Built, committed, in `.output/chrome-mv3`; the user reloads.
- **Zoom:** a lesson on Sunday, or in a virtual room, links to the one Zoom item that fits it (`lib/zoomLink.ts`). When it is not certain which, the link is "Zoom בדף הקורס". Both real Sunday lessons got the right item. Items named "הקלטות…" are never used.
- **Before the files tab was opened once** there is no saved list, so the link goes to the course page.
- **"שיעורים נוספים" is gone.** Only a course's next lesson outside the seven days, or one with a change, is still listed.
- **"שעת קבלה ומייל למרצה"** is at the top of every tab and in the popup's links. It opens `#posts/help`: every course, with both buttons.
- **Courses with nothing** are cards with "אין הודעות כרגע" and the like, in four tabs.
- **Checked:** 862 unit and 47 browser tests, `ux-expert`, real data, clean install. **Not checked:** the Zoom item's own page, a real room together with Zoom, contrast measured.

**0.39.0 is ready (19:06): the timetable by semester** (docs/SEMESTER.md). Third chip in מערכת שעות, "לפי סמסטר". "טעינת המערכת" opens מידע-נט in a tab of its own, picks "שנתי", reads both semesters and closes the tab.
- **On the real site:** 19 lessons (8 and 11), both overlaps marked. The first try failed: Friday's name was matched wrongly, and no test had a Friday. Now every weekday is tested.
- **Read only by the button,** never when the user has that screen open.
- **Not checked:** the login prompt on the way (same code as the exam dates), a semester with six days.

**1.0.0 is ready (19:07).** The same code as 0.39.0 with a new number. Everything the user asked for is in, except what waits for them.
- **Read again before the release:** all large code since the audit in 0.33.1 (downloads, ZIP, Zoom rule, semester list). Nothing to fix. `npm audit`: no known holes.
- **Not yet tried for real:** handing in a file, importing the calendar, a smaller copy or sound only by the button.
- **Waits for the user:** a screenshot of the AI question at hand-in, three NotebookLM screenshots.
- **Now (19:14): 1.1.0 completes the MVP** (user: "this should be part of mvp"): final grades, extra questions at hand-in, real NotebookLM pictures. See docs/BACKLOG.md.
- **Grades list, seen 19:14:** מידע-נט, "רשימת ציונים": `#R1C1` year (`-1` = all), `#R1C2` semester (`0` = whole year), then "ביצוע". Per semester a `details` with `h3` "שנה תשפ"ז סמסטר א", inside it `.Father > .Box_ph.card`: `h2.pagetitle` (code, name), `.InRange` (credits / hours / "מועד 1"), `.InRange` (kind), lecturer, `strong` "ציון: טרם", a button "התפלגות ציונים", "תאריך אחרון לערעור:". 28 cards, no number yet.
- **NotebookLM pictures: later** (user, 19:19). Google refuses a login in Claude's window ("not secure"), so the user takes them in their own Chrome; the three shots are listed in docs/DOWNLOADS.md.
- **Whole-MVP check** (user, 19:19: "check if all features are built sturdy and wont bug out in the small changes and that the UI is built for easy usage"): running, results go to docs/STURDY.md.
- **The AI question:** not in any of the forms and tasks looked at. Task 26331 is not linked in the course sections 8 to 13 and was not opened.

**AI question at hand-in, still not found.** Looked at four more handed-in tasks (20888, 54813, 20711, 57713): nothing about it. 26331 is not linked on its course's main page and was not opened. The user is asked for a screenshot at their next hand-in.

## What it is
A Chrome extension for Colman's Moodle (https://moodle.colman.ac.il). It uses the browser's normal login and never sees the password.

Working today:
- Popup with open homework: course, due date, time left. Groups: overdue but still open, today, next 7 days, later, and a collapsed "submissions closed" section.
- Next Zoom meeting, quick links with unread counts, and the course list.
- Dashboard with seven tabs (homework, tests and grades, files, recordings, timetable with the exam calendar and the semesters, messages, help), grouped by course, and three cards with what comes next.
- Refresh every 30 minutes (or a time the user picks), a number on the icon, and one reminder before a deadline (3 days, or a time the user picks; can be turned off).
- Always in Hebrew, whatever Chrome's language is. Light and dark mode.

## Status (2026-12-24)
| Part | State |
|---|---|
| M0 to M6: popup, refresh, badge, reminder | Done, used on the real site by the user |
| D1 to D3: dashboard, tests, grade posts, test score, marathons | Done |
| D4: exam reminders, "what do I need in the exam?" | Done, except final grades: wait for the first number in מידע-נט |
| D5: search and new grade alert | Done. The alert waits for a newly published grade |
| D6: study tools | Calendar file done. One real import by the user is open. Study pack done |
| D7: ask a lecturer for a שעת קבלה | Done with sending (0.20.0). The first real request went through, 2026-12-25 |
| D8: five tabs, one colour per course | Done. Waits for the user's opinion |
| M7: manual checks | Done. What only the user can try is in docs/BACKLOG.md |
| M8: README, zip, CI | Done, 1.0.0. The CI file is written and waits until the repo is on GitHub |

The DoD checklist with proof is in [DOD.md](DOD.md).

## D8, the new look: built
Decisions and data rules: [D8-TABS.md](D8-TABS.md) (wins over the spec). Screen spec: [D8-SPEC.md](D8-SPEC.md). Pictures and CSS: `private/looks/plan/`.

- **Steps 1, 2a and 2b, the five tabs: done and committed.** 374 unit and 15 browser tests pass. `ux-expert` reviewed the pictures and all 16 points are fixed.
  In the real window: all 34 activities appear once, one colour per course in every tab, no errors, no overflow. The user was asked to reload and look.
- **Step 3, the popup: done and committed.** Each row in its course's soft colour with the short name; the same labels for urgent (◷) and late (!) as the
  dashboard; still sorted by deadline, not grouped by course. A course without a saved colour stays neutral. Names are shortened from the course list, never from
  the items. Shared rules for `.group` and `.item` are in `components/base.css`, the 3-day rule is `dueSoon` in `lib/moodle/items.ts`.
  376 unit and 16 browser tests pass. With the real homework: colours and names match the dashboard, right order, no errors. `ux-expert` found no "must".
- **A sideways scrollbar in the popup opened as a page is not a bug.** From the toolbar, Chrome widens the popup to fit the scrollbar (measured: 360 to 375 px).
- **Open:** the user's opinion of the new look.

## The user's feedback on the tabs: built (2026-12-24, pictures from their own Chrome)
1. **Column titles** are missing in the tables.
2. **The full file list** is hard to read: it flows down three columns.
3. **The timetable "misses all the courses":** in their Chrome no lessons were saved, because the מידע-נט home page had not been opened since connecting. Only a Zoom
   meeting from Moodle showed. The page must say that clearly. Not checked again: whether the button's link ends on the page with the lessons. In the test
   window it stops at the college login (13:20), and only the user may log in.

**Design (`ux-expert`, 2026-12-24):**
- One quiet title row per tab, sticky under the tabs. At 48rem and below it is hidden and the cells carry small labels, which screen readers also use.
- Tests tab: the cells move so the titles stay true (name, date, grade and files).
- Full list: one file per line, every section with a heading and count, files without a section under "חומרים נוספים".
- Timetable not loaded: an amber notice with the button, and Zoom meetings under their own heading. Once loaded, courses without lessons are named at the bottom.
- Top line: "מפגש Zoom" when only Moodle knows the next meeting, and "עוד לא נטען" when lessons or exams were never read.

**State: done and committed, 0.10.1.** 402 unit and 17 browser tests pass, and so do compile, lint, format and build. On the real courses in the test window: the titles
line up with every row and stay under the tabs, every file has its own line, and all 9 courses are accounted for in the timetable (6 with lessons, 3 named at the bottom).
- Added after looking at the real pictures: a long course's name stays in sight while scrolling, and the file buttons of a test stay together.
- `ux-expert` found no "must"; its 6 smaller points are fixed (the tests column says "תאריך", because "מועד" also means the sitting; tab height in `rem`).
- The ponytail review found nothing. Not checked: a real screen reader.
- **The timetable works in the user's own Chrome (2026-12-24):** they logged in to מידע-נט and the lessons appeared.

## "Empty" files: the links were the problem (0.10.2, 2026-12-24)
The user reported that things like סילבוס and מקורות קריאה are "totally empty", and asked to hide empty links by default, with a tick to show them.
- **Checked on the real courses:** all 7 syllabus files are real PDFs. Our link stopped at a Moodle page with one small link. 4 of 6 reading lists have content; our link
  needed a second window, which Chrome can block. The other 2 (courses 261 and 294) say "קישור זה אינו זמין" at the library, also from Moodle.
- **Fixed:** `directUrl` in `lib/moodle/search.ts` gives the address Moodle's own course page uses (`redirect=1`, `lti/launch.php`). Used in חומרי לימוד, the study pack and the
  search. Tried on the real courses: the PDF, a reading list and a Zoom recording each open in one window.
- **Not built: the automatic "hide empty" filter.** Moodle's list does not say whether an item is empty. The library is another site, outside the colman.ac.il limit the user
  chose, and opening it signs the user in there.
- **Instead, approved by the user (2026-12-24):** a "הסתרה" button on each file. Hidden files stay hidden, and a tick box "הצגת מוסתרים" brings them back.
  - The button sits before the type, always visible in quiet text. (`ux-expert` suggested showing it on hover only; the main session decided against it, easy to miss.)
  - Right after hiding, the row stays as "הוסתר: ..." with "ביטול הסתרה", so nothing slides under the mouse. It is gone after leaving the tab.
  - Starred files can't be hidden; starring a hidden file brings it back. Search still finds hidden files. Counts leave them out. A course never disappears.
  - Saved as `hidden` in `storage.local`, by Moodle address. The tick is off again after a reload.
  - Folders checked too (14:20): all 15 have files, 2 to 22 each. The only broken items found are the two reading lists.
  - **Don't open the 24 text pages (`page`) of course 1040 in a check:** Moodle tracks completion for all of them (`istrackeduser` in `core_courseformat_get_state`), so opening
    one may mark it as done for the user. Whether they are empty stays unchecked on purpose. Look at that field before opening items in any course.
  - **State: done, 0.11.0 (2026-12-24).** All checks pass: 410 unit and 18 browser tests. In the real window, on the final build: "מקורות קריאה" was hidden, its row did not
    move, it stayed hidden after a reload, the tick showed it, and undo brought it back. The saved list is as before.
  - `ux-expert` found no "must". Done: lighter button, clearer undo and tick box, the failed-save notice on narrow windows. Not done: hiding the type of a just hidden
    row on narrow windows, because it moved the undo button 60 px away (the browser test caught it), and putting a new file's button on its name's line there.
  - The ponytail review found nothing to fix. Not checked: a real screen reader, touch.
- **A test-only trap:** the mock Moodle uses HTTP/1.1, where Chrome allows six connections to a site. A redirect that we stop (logged out) keeps its connection, so about the
  seventh logged-out request in one test waits 20 seconds. The real Moodle uses HTTP/2: eight stopped redirects in a row were answered at once. No code change needed.

## Everything left in the plan: done, 0.14.0 (user's request, 2026-12-24)
The user wants all plans finished, then goes over the result and asks for fixes.
- **Filter by course** in the popup and panel (`entrypoints/popup/CourseFilter.tsx`): only with 8 or more open tasks from 2 courses, so a short list stays clean. Not saved.
- **How often to check Moodle:** 15 minutes, 30, an hour or 3 hours (`checkMinutes` in `lib/settings.ts`, `schedule()` in `background.ts`). The panel waits 5 minutes longer.
- **Bug found with a moved clock, fixed:** the homework reminder 3 days before said "בעוד יומיים". It now uses the calendar day, with the date and time.
- **Checked with the real saved homework and exams and a moved clock** (inside the extension only, Moodle blocked meanwhile, everything restored): one reminder at 72 hours
  and no repeat, the icon empty at 49 hours and 1 at 47, "באיחור" with the red mark an hour after the deadline, the exam reminder 3 days before.
- **GitHub checks:** `.github/workflows/checks.yml` is written. Install, types, lint, format, unit tests and build pass on a fresh copy
  of 0.13.0. The browser tests step and GitHub itself are untested.
- **Full review of the code added since 0.9.0** (0.13.0, 2026-12-24): nothing to fix. The five files left out then (`Tests.tsx`, `Calendar.tsx`, `App.tsx`,
  `tracker.ts`, `moodleClient.ts`) were read after 0.17.1: nothing to fix, and `npm audit` finds nothing. The review before 1.0.0 is done, unless code changes again.
- **Left out on purpose:** reading homework through Moodle's calendar link while logged out. The link holds a secret key that would have to be saved, it can't tell what was
  submitted, and the saved list already shows then. Also the open-tab fallback and a local Moodle: not needed, direct fetching works.
- **Checked:** 444 unit and 19 browser tests, `ux-expert`, code review, the real window and a clean install of the zip.
- The test browser was restarted, see "Restart of the test window" below.

## One button that loads the exam dates: done, 0.18.0 (user's request, 2026-12-24)

- **Where:** מבחנים וציונים. "טעינת מועדי המבחנים" in the box when they were never read, "עדכון מועדי המבחנים" in the notices old / past / unreadable and, quiet, under
  מבחנים קרובים. The calendar and the top line link there.
- **How:** `loadExams` in `entrypoints/dashboard/getFile.ts`. Always a new background tab, because an open one may be old: menu button, "ביצוע", saved, closed again. The tab stays only
  if it was shown for the login. One press at a time, files included.
- **Real site, 21:17:** the saved dates were emptied in the test window; one press brought back the same 14 in 4.2 seconds, "עדכון" in 5.4. The dashboard stayed in front.
  Not tried there: the login case.
- **Checks:** types, lint, format, 537 unit and 26 browser tests. `ux-expert`: one must (the button stays beside "אפשר לנסות שוב") and two shoulds, all fixed.

## Filter the messages by date: done, 0.19.0 (user's request, 2026-12-24)

- **Where:** הודעות, "פורסמו:" under the topics: the last 3, 7 or 14 days, more than a month, or specific dates. Plan and rules: [POSTS-DATES.md](POSTS-DATES.md); code: `filterByDate` in `lib/tabs.ts`, `Posts.tsx`.
- New messages, marathons ahead and messages without a date always stay in the 3, 7 and 14 days. In the other two choices a notice says when such a message is hidden. Not saved: a reload shows everything.
- **Also fixed (found by the design review):** "ניתוק ומחיקה" asks first; leaving the page warns about a note that was not saved; "רענון" keeps the focus and its end is announced; the oldest Chrome is now 123.
- **Real messages, 21:33:** 50 in all; 4, 12 and 17 in 3, 7 and 14 days, 17 older than a month. Kept when changing tabs, no sideways scroll at 400 px, "seen" marks untouched, "טוען…" ends after about 10 seconds.
- **Checks:** types, lint, format, 549 unit and 27 browser tests. `ux-expert`: no must, three shoulds, all fixed. The zip was installed in an empty browser: no errors, no web requests, no site
  access before asking. The unsaved note warning was tried in a real Chromium with invented courses: it asks only while the note differs from the saved one. Not checked: a screen reader, Chrome 123 itself.

## New design review: all 18 ideas approved (user, 2026-12-24)

Three `ux-expert` agents, 18 joined ideas and 4 real problems: [UI-IDEAS-2.md](UI-IDEAS-2.md). The order is in [BACKLOG.md](BACKLOG.md). The 4 problems are fixed in 0.19.0.

Shown to the user on 2026-12-24, with before and after pictures (invented data, private page): https://claude.ai/artifact/Ln6MPstdLHjYxQcSrmt6VG
"Yes, build all the ideas": for idea 9 this means (a), one line per exam, as recommended. Idea 14 replaces the thin top line. The plan for part 1 is ready: [LOOK-1.md](LOOK-1.md). Not started.

**Project manager (user's request, 2026-12-24):** `.claude/agents/project-manager.md` keeps the task list, runs the approved work and proposes ideas. To talk to it directly: `claude --agent project-manager`.
New ideas are built only after the user picks them.
Its first check changed the order of the look work and found clashes, now in LOOK-1, [LOOK-2.md](LOOK-2.md) and D7-SEND. The user approved all five of its feature ideas on 2026-12-24 ("yes, build all five ideas"); the order is in the task list.
**0.24.0, files as cards, done (25 December).** Courses with recent files or a study pack are blocks, the rest are cards; the open course's name stays in sight at the top instead of the approved closing line at the bottom (the user is told).
Two fixes after the user's report "it does not update live even after I press refresh":

- **Cause:** "רענון" loaded homework, messages and grades, but not the file list, which was reloaded only once a day or by "עדכון הרשימה". And an open dashboard never refreshed by itself.
- **Now:** "רענון" loads the file list too; opening the files tab reloads it when it is over 10 minutes old; an open and visible dashboard updates itself in the period picked in the settings (`refreshAll` in `App.tsx`, `load` in `Search.tsx`).
- **Real check:** one press took 9 seconds and brought today's lecture file 8 of the computer course. Moodle's own course page had no class exercise 8 at about 08:14.
- 666 unit and 32 browser tests, types, lint, format, zip and a clean install are fine. Saved data stayed as it was. Not checked: a screen reader, Chrome 123, and the automatic update over real time (only with a test clock).

**0.25.0, a days filter in every tab, done (25 December).** Asked by the user at 08:05: [DATE-FILTER.md](DATE-FILTER.md). One shared rule (`filterByDate` in `lib/tabs.ts`) and one shared line (`DateFilter.tsx`).
After the `ux-expert` review: the menu no longer moves when a choice is made, the numbers on the view buttons of מבחנים follow the filter, "לא ידוע" instead of "תאריך לא ידוע".
675 unit and 33 browser tests, types, lint, format, zip and a clean install are fine. Every choice was tried on the real courses in all tabs: no errors, tab numbers and saved data unchanged. In the files tab almost everything is hidden by any choice, because only files found since the installation have a day; the line says so.
Not checked: a screen reader, Chrome 123.

**0.29.0, own tasks, done (25 December, 10:50).** מטלות, "הוספת משימה": a title, a course and a date. They are listed, counted on the icon, announced and put in the calendar file with the homework, always marked "✎ משימה שלי". Saved only in the browser. Plan: [OWN-TASKS.md](OWN-TASKS.md).

- 746 unit and 37 browser tests, types, lint, format, zip and a clean install are fine. `ux-expert`: 2 must, 6 should, 3 nice, all fixed; the new pictures were checked by the main session.
- Real window: one test task added beside the real homework, counted, seen in the popup, ticked and deleted; no overflow at 780 and 400 px, saved data as before.
- Not checked: a screen reader, a real reminder for an own task, Chrome 123. The same task edited in two tabs: the last save wins.

**Now (10:50):** `coder` starts 0.30.0, handing in homework, with `brief-300.md` in the scratchpad (its content follows [SUBMIT.md](SUBMIT.md)). No production build before the review. **10:58:** the code is written and read once by the main session (one press sends once, "הוגש" only from Moodle's own page: it follows the design); four small points went to `coder`, who is writing the tests. **11:01:** the tests are written and read (they count uploads and saves in the mock Moodle), and 174 pictures of 29 states exist; `ux-expert` reviews them while `coder` finishes (11:12: the first reviewer hung for ten minutes on a request, as before; a new one was started with a short brief). The check for the real window is written: `real300.mjs`, which blocks every upload and save. **11:12: built.** Compile, lint, format, 780 unit and 42 browser tests pass; four breaks on purpose were caught. Ready for the user so far: 0.29.0 (`.output/chrome-mv3`). The brief for 0.31.0 (one scale) is written too, `brief-310.md`; it starts after 0.30.0 is committed, because both change `style.css`. **11:16:** the pictures are reviewed: 4 must (one text said both "already handed in" and "nothing handed in"; a failure before sending did not say that nothing was sent; the row's button looked like the sending button; numbers in the wrong order), 8 should, 3 nice. `coder` is fixing all 15. On the real site, only reading: the page of a task that is not handed in yet is what the code expects. Then: new pictures, production build, `real300.mjs` (blocks every upload and save), zip, commit. Open until the user's first real hand-in: whether Moodle accepts an upload from an extension.

**New idea from the user (25 December, 10:54): send course material to a chosen NotebookLM notebook.** Checked in Google's documentation: there is an official API for personal accounts, for files and sound, not for MP4 video. Findings and what is needed first: [NOTEBOOK.md](NOTEBOOK.md). **10:55: the user approved it for class files** ("yes, build it for class files"): 0.32.0, after one scale of sizes and before 1.0.0. 10:58: the design by `ux-expert` is in the plan. Sign-in is by a window where the student chooses the account, because Chrome's own route could take the college account, which Google refuses.

**New request (25 December, 10:39): prepare for the Chrome Web Store, after 1.0.0.** Plan: [STORE.md](STORE.md). Only preparation: the account, the upload and the submission are the user's. Not started.

**New request (25 December, 10:06): hand in homework from the extension**, by choosing a file beside the task: [SUBMIT.md](SUBMIT.md). 10:09: the real forms were looked at without submitting, and the plan is written: no new permission is needed; some tasks take only typed text, and those lead to Moodle. Now `ux-expert`, then `coder` after 0.29.0. 10:38: `ux-expert` had hung on a request and was restarted; its design goes into SUBMIT.md. **10:40:** the design is in SUBMIT.md (its "Corrections to the plan" win). 10:41: looked at a handed-in task on the real site, only reading: Moodle marks the state with a class, not only words, so "הוגש" can be told safely. The brief for `coder` is written; it starts after 0.29.0 is committed.

**0.28.0, the recordings tab, links only, done (25 December, 10:02).** הקלטות: a card per course, a line per lesson with its date and length, links to the shared screen and the speaker in Moodle. Read only when the tab is opened, one request at a time, nothing saved. Plan and findings: [VIDEO.md](VIDEO.md).

- 723 unit and 36 browser tests, types, lint, format, zip and a clean install are fine. Real courses: 93 lessons in six courses, 6 seconds, no overflow at 780 and 400 px, saved data as before.
- Found on the real site: Moodle remembers a search over all courses, set by the button of a Zoom activity, and then lists come back empty. The extension empties it when it sees one, and never calls such a list "אין הקלטות".
- `ux-expert`: no musts; all its points are in. Downloads wait for the college's answer.
- Not checked: a screen reader, Chrome 123, watching a recording through a link.

**New request (25 December, 08:31): a new tab for all recordings, with a link to the Zoom recording of each lesson and a download button (quality, or sound only).** 0.28.0: [VIDEO.md](VIDEO.md). Looked at one real video: a plain 720p MP4 on `colmanstreaming.openapp.co.il`, one quality, no separate sound. Saving the video is simple; the sound needs access to that one site. **The user said yes (25 December): sound-only is in**, with that access optional and asked at the first press. `ux-expert` designed the tab; texts and states are in VIDEO.md. Before coding, three things to check on the real site are listed there.

09:20, real site, look only: the college copies the Zoom recordings into Moodle's own video list, with the lesson's date in the name and each lesson twice (shared screen, active speaker). That list becomes the main source; details in VIDEO.md. The rows are redesigned (one line per lesson, two views). The same six courses have Zoom and Moodle videos, so 0.28.0 reads Moodle's list only, without Zoom's page and passwords. **09:31: downloads (video and sound) are on hold:** the video server refuses requests that do not come from Moodle's page, and pretending to be it would get around a limit. The tab is built with links only until the college allows downloading. See the top of VIDEO.md. 09:34: the brief for `coder` is ready (`brief-280.md` in the scratchpad), with the page's exact structure.

**0.27.0, the exam calendar, built (25 December, 09:42), done.** מערכת שעות has two views: שיעורים and מבחנים (`#week/exams`). Plan: [EXAM-CALENDAR.md](EXAM-CALENDAR.md); day rules in `lib/examCalendar.ts`, the view in `ExamCalendar.tsx`.

- 712 unit and 35 browser tests, types, lint, format, zip and a clean install are fine. Real data: all 13 exams, each in its weekday's column, 6 second sittings dashed, no overflow at 1440, 780 and 400 px, a press opens the course's card, Back returns, saved data as before.
- `ux-expert`: no musts; all seven small points are in (days that passed have no fill, three lines for a name at 780 px, bold dates in the phone list, its own text when מידע-נט is not connected, no "none found" beside "all passed").
- Not checked: a screen reader, Chrome 123.

The design of own tasks is in its plan. **10:45: the user dropped one course at a time** ("yes, drop one course at a time"): it is not built. One scale of sizes becomes 0.31.0, then 1.0.0.

**The user (25 December, 09:18): "tell me when all the things i asked are implemented".** So: keep going through 0.26.0 to 0.31.0 and send one clear message when all of it is in, with what only the user can do.

**0.26.0, courses as cards in the other tabs, done (25 December, 09:27).** The user: "do the same for the rest". Plan: [CARDS.md](CARDS.md). Shared parts: `CourseCard`, `Part`, `useKeptOrder` in `parts.tsx`.

- After the `ux-expert` review: stronger contrast under the mouse, rows start under the course name (no empty course column), lecturer buttons in one line at the bottom of the card, no spare height on narrow windows. The column titles keep their space, so opening a card moves nothing (it moved 37 px on short pages).
- 682 unit and 34 browser tests, types, lint, format, zip and a clean install are fine. Real courses: every tab and view, no overflow at 400 px, the exam link opens its card, saved data as before.
- Known: a link into a card that the days filter hides opens only the tab; on windows about 320 px high the sticky lines take half the screen. Not checked: a screen reader, Chrome 123, a picture of the filled request form inside a card.

**0.23.0, the look part 2, is built, 2026-12-25:** three cards at the top, "אין מטלות פתוחות", topics in one line on narrow windows, settings, folds, the new icon. Plan [LOOK-2.md](LOOK-2.md), values [LOOK-VALUES.md](LOOK-VALUES.md).

- Checks: 661 unit and 31 browser tests, zip, clean install in an empty browser. `ux-expert`: four musts and six small fixes, all in.
- Real data, look only: three cards of one height, the tabs start at 166 px (wide), 189 (780 px) and 294 (400 px), the chosen topic in view, settings in the new order, no errors, saved data as before.
- "No open homework" is said only when the list is good (at most 24 hours old) and every course was checked. One rule, `done` in `App.tsx`, for the card and the tab.
- One browser test failed between 00:00 and 00:30, because "half an hour ago" was yesterday. Fixed.
- Waits for the user's opinion. Not checked: forced colours, a screen reader.

**0.22.0, the look part 1, is built, 2026-12-24:** ideas 1 to 10. Plan [LOOK-1.md](LOOK-1.md), values [LOOK-VALUES.md](LOOK-VALUES.md).

- Checks: 632 unit and 29 browser tests (sizes and positions are measured there), text contrast at least 5.01, zip, clean install in an empty browser.
- `ux-expert`: two musts and eight small fixes, all in. The missing course name at 800 px was only the full-page picture.
- Real courses, look only: five tabs in light, dark and at 400 px, no errors, no sideways scroll, saved data as before, the popup's button in sight.
- Waits for the user's opinion. Not checked: forced colours, a screen reader, Chrome 123 itself.

**0.21.0 is built, 2026-12-24:** the message mark on a lesson, changes in the exam dates, the reminder before the last day to appeal. Plan and texts: [CHANGES.md](CHANGES.md).

- Checks: 623 unit and 28 browser tests, zip, clean install in an empty browser. `ux-expert`: no musts; five of six small fixes are in. Left out: at 400 px "התאריך שונה" beside the exam in the top line, which 0.23.0 replaces with cards.
- Real data, look only (22:11): 49 messages, no lesson marked, and that is right: the one fitting message was about 6 December, the other two are about a test and about office hours. No exam mark yet, as there is only one reading.
- Not seen for real yet: a mark on a lesson, a changed exam, an appeal reminder (none of the tests has a last day to appeal).
- Limits: with reminders at 1 day, the appeal reminder comes on the last day itself. "14.10" beside a weekday is read as a date. A room change followed by a change of the hour only shows the hour.

The plan for the first three (a message mark on a lesson, changes in the exam dates, a reminder before the last day to appeal) is in [CHANGES.md](CHANGES.md); with the texts and places from `ux-expert`, and checked against the real saved titles and exams. Not started: after 0.20.0.
Plans ready for all later versions: exact values for the look in [LOOK-VALUES.md](LOOK-VALUES.md), features 3 and 5 in [OWN-TASKS.md](OWN-TASKS.md) and [ONE-COURSE.md](ONE-COURSE.md).

## After that: one-press sending and "פניה למרצה" (user's decision, 2026-12-24)

The user chose both. This changes the older rule that the extension never sends:

- **One-press sending:** the dashboard shows the lecturer, the user's email address and the message, with one "שליחה" button. Only that press sends, once.
  Never in the background, never to several lecturers, never again by itself after an unclear answer.
- **"פניה למרצה":** a button per course that opens the college's form with an empty message. The user writes and sends there.
- The first real sending is done by the user, never by Claude. The mock proves the rest.
- **Built, 0.20.0, 2026-12-24.** Plan, texts and review: [D7-SEND.md](D7-SEND.md). The buttons are in הודעות, topic "עזרה ושעות קבלה".
  - Mock: one press sends once, also on a double click. Nothing is sent after a change of lecturer, email, phone or text, a reload, another page, a closed tab or the user's own "ביצוע".
  - Checks: 575 unit and 27 browser tests, zip, clean install in an empty browser (no site access, no requests, no errors).
  - Real site, look only (21:53): 7 courses with both buttons; one form opened and filled, lecturer, email and phone shown in the dashboard; "ביטול" closed the form's tab, and nothing was recorded.
  - Editor: the real form has TinyMCE 8.10.2. `fillEditor` was tried with that version on a local page: 10 texts right, and it refuses after a change by hand.
  - **Not known until the user's first real request:** whether the site accepts the extension's press on "ביצוע", and what it answers.
  - Known limit: if the user opens another course's contact form by hand while a request is being prepared, that form can take the message. The panel then shows that form's lecturer, so the name must be read before "שליחה".
- **Real form, looked at 2026-12-24 (nothing typed or sent):** lecturer `R1C6` chosen (one option), email `R1C3` and the second phone `R1C2` filled in by the site,
  message `R1C4` empty and marked `_must`. One "ביצוע", a plain button without a confirm mark. No captcha seen. What the site answers after sending is unknown,
  so the extension must not claim "sent" until a real answer was seen.

## The test file buttons: done, 0.17.1

User report, 2026-12-24: the buttons in מבחנים וציונים "don't work". Cause: they needed the tests page of מידע-נט open in another
tab, and the message saying so was at the top of the tab, out of sight when scrolled.

- **Now one press does it all** (`entrypoints/dashboard/getFile.ts`): an open tests tab is used at once. Otherwise מידע-נט opens in a
  background tab, the page script clicks "הצגת מחברות - בחינה" and then "ביצוע" there (each once), and the file downloads.
  After 12 seconds of silence the tab comes to the front for the login, and the press goes on by itself, for 2 minutes at most.
- **Safety:** `findStep` returns nothing on the contact form, whose "ביצוע" sends a message. Tabs the user opened are never moved.
- **No new browser tab for the file:** `data-target` is cleared, so Chrome's popup blocker has nothing to block. The site serves both files as attachments.
- **An old tests tab without a login:** the page is watched for 5 seconds after a press. If another page came instead of the file, the press goes on in a new tab.
  Never seen on the real site, only in unit tests: with the cookies of מידע-נט removed the file still came.
- **Messages** sit under the pressed row. The score form has its own Hebrew messages for a missing number or file.
- **Checks:** types, lint, format, 518 unit and 25 browser tests pass. `ux-expert`: nothing left to fix.
- **Real site, 2026-12-24, 20:28:** with no מידע-נט tab open the first file came after 4.6 seconds, the second at once from the same tab. The dashboard stayed in front.
  Not tried there: the login case.
- **User, 2026-12-24:** "the buttons work now", in their own Chrome.
- The window of `tools/browser.mjs` has the popup blocker off, so it can't prove that a new tab opens in the user's Chrome.

## 12 ideas for a better UI: done, 0.15.0 to 0.17.0 (user's choice, 2026-12-24)
- Two reviews of 30 pictures with the real data (personal, so they stay outside the repo). The user chose all 12: [UI-IDEAS.md](UI-IDEAS.md), in three steps: 0.15.0
  (small ones), 0.16.0 (messages order, search, grades buttons), 0.17.0 (recently added files, next lesson and exam in the popup).
- Each step: `ux-expert` guidance, `coder`, review, all checks, the real window, pictures to `ux-expert`, commit.
- State: the guidance for all three is in [UI-IDEAS-DESIGN.md](UI-IDEAS-DESIGN.md). All three steps are done.
- **0.15.0, done:** ideas 1, 3, 4, 5, 6, 7 and 8. Types, lint, format, build, 469 unit and 21 browser tests pass. The zip installs cleanly.
  - **Real data:** the task link goes to Moodle, lesson and exam show their hour, one line says that no exam has a room, 14 grades in the new look, column titles appear only
    with an open course, no lecturer in the Zoom row, nothing cut off at 1440, 1000 and 400, saved data unchanged.
  - **Found in the pictures and fixed:** in medium windows the top line cut the room number and the exam's hour, so what was left looked like another room ("5ב") or hour
    ("6:00"). The room is now shown whole or not at all, and below 62rem each part has its own line. A browser test fails without the second fix.
  - **Not checked:** a screen reader, and the link and buttons with touch.
- **0.16.0, done:** ideas 2, 9 and 10. Types, lint, format, build, 485 unit and 22 browser tests pass. The zip installs cleanly.
  - **Messages:** today's events, then new ones, then by date, for messages and courses alike. After "seen" nothing moves until the page is loaded again. "היום" in a title counts
    from the posting day.
  - **Search:** results by course in its colour, the file list hidden meanwhile and back as it was. Enter only moves the focus.
  - **Filters:** `#tests/grades` and `#tests/exams`. Under ציונים, courses with a real grade come first, then the newest result, also one inside a closed list (a bug found in review).
    The reminder, the grade alert, the top line and מטלות link straight to the right filter.
  - **Real data:** today's marathon comes first and the tab says "היום"; the filters show the right rows; nothing cut off at 1440, 800 and 400; saved data unchanged.
  - **First real new grade since the alert was built** (24 Dec): the dashboard marks it as new. Whether the notification came is not known: in my window the dashboard was opened,
    which counts the grade as seen. Asked the user whether their Chrome showed it.
  - **Known limit:** a "הודעה חדשה בלוח ההודעות" row goes away after "seen", as before.
  - **Not checked:** a screen reader and touch.
- **0.17.0, done:** ideas 11 and 12. Types, lint, format, build, 499 unit and 24 browser tests pass. The zip installs cleanly.
  - **Recently added files:** `seen` on each item of `searchIndex`, set by `loadSearchList` in `lib/moodle/search.ts`; the rule (14 days, 3 per course or 5 when new) is
    `recentFiles` in `lib/tabs.ts`. A file gets a date only when an older good list of that course exists, so the first run marks nothing. The full list stays complete.
  - **Popup and side panel:** `entrypoints/popup/Next.tsx`, from the saved timetable, with no new request. A lesson and its Zoom meeting are one row, by the dashboard's own rule. A
    Zoom meeting without a lesson keeps its whole title when it says more than the course ("תגבור").
  - **Fixed after the pictures:** a room that is only a number looked like an hour, so it now says "מיקום: 7"; a room moves to the next line whole.
  - **Known limits:** the file list loads only when חומרי לימוד is opened, so a file is dated on that day; a file added while its course failed to load gets no date.
  - **Not checked:** a screen reader, touch, and the real frame of the side panel.
- **Checked on the real saved data (counts only), rules to build on:**
  - Idea 4: all 13 exams ahead have a time and none has a room, so say it once above the list, not on every row.
  - Idea 8: all 6 Zoom meetings are titled "קורס <course>, סימסטר …, מרצה: <name>". Only that shape may be shortened to the course name.
  - Idea 10: all 18 graded activities have a due date. Moodle gives no date for the grade itself.
  - Idea 11: new files are in the tracker's `changes.files`, with no date of their own.
  - Idea 12: 2 of the Zoom meetings fall during a lesson, so the popup must not show the same class twice.
- **Bug found by both and fixed (0.14.1):** in a narrow window, a second lesson on the same day showed its time beside the first lesson's room. Each lesson is now its own
  block (`.lesson` in `Week.tsx`). A browser test fails without the fix. Checked with the real timetable at 400 and 1440.

## The side panel: done, 0.13.0 (user's request, 2026-12-24)
The homework list stays open next to any page. New `entrypoints/sidepanel/`, which reuses the popup's list. The toolbar icon still opens the popup.
- **Opening:** a button in the popup calls `chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT })`. Tried in a throwaway browser: the panel opens.
- **Permission:** WXT adds `sidePanel` by itself. No access to more sites.
- **It stays open for hours,** so the list must follow the worker's 30-minute refresh, an old error must go away after a good refresh, and the "בעוד…" times are redrawn
  every minute.
- **Content** (`ux-expert`): homework, next Zoom meeting, closed fold, notices and the dashboard button. No quick links or course list: they stay in the popup.
- **Logged out:** the worker saves only good refreshes, so the panel also refreshes by itself when nothing was tried for 35 minutes. That brings up the notice.
- **Button in the popup:** "השארת הרשימה פתוחה בצד", under the dashboard button. The popup closes only after the panel opened; otherwise it shows a message.
- **Oldest Chrome:** 123 from 0.19.0, for the colours (`light-dark()`). Before, 116, the first that can open the panel from a button.
- **Code:** `live` in `useMoodleData` (`components/Page.tsx`), `panel` in `entrypoints/popup/App.tsx` and `Report.tsx`, the page itself in `entrypoints/sidepanel/`.
- **Keyboard focus** is not put back on a row that changes group: that could take the keyboard from the page beside the panel.
- **Checked:** 432 unit and 19 browser tests pass. In the real window the popup closed, the panel opened with the same 5 rows, nothing cut off, and the update time moved
  after a minute. `ux-expert` and the code review found nothing left to fix.
- **Not checked:** the panel's frame on the screen (the extension's name above it: if Chrome does not show it, delete the `h1` rule in `entrypoints/sidepanel/style.css`),
  a real wait of 35 minutes, and Chrome 116 itself.

## The reminder setting: done, 0.12.0 (user's request, 2026-12-24)
Choose how long before a deadline the reminder comes: 1, 2, 3 (default), 5 or 7 days. One setting for homework and exams, on the settings page.
- **Saved** as `reminderDays` in `storage.local`. The tick box `reminders` stays the on/off switch.
- **Trap:** a deadline already announced 3 days ahead must be announced again after switching to 1 day. So `reminded` keeps only deadlines inside the current range.
- The orange colour (3 days) and the number on the icon (48 hours) stay as they are.
- **Look** (`ux-expert`): a plain list under the tick box, "כמה זמן לפני המועד", disabled while the box is off. No extra explanation.
- **Known limits:** going from 3 days to 1 and back to 3 can announce the same deadline again. For an exam without a time, shortening the range can skip the second reminder
  if the change is made in the few hours just before it would come.
- **Code:** `reminderDays()` in `lib/settings.ts`, the range in `lib/alerts.ts`, the list in `entrypoints/options/Options.tsx`. The worker checks again when it changes.
- **Checked:** 425 unit and 18 browser tests pass. In the real window one deadline 105 hours away was announced at "שבוע" and left the sent list at 1 day; the setting
  was put back. `ux-expert` and the code review found nothing to fix. On the final build (2026-12-24):
  the list's text is readable in dark and light (contrast 14 and 16.9, measured from the colours), and Chrome accepted one notification after choosing "שבוע".
  Not seen by eye: the open list and the notification on the screen.

## Study pack, the rest of D6: done (2026-12-24)
- **One tool instead of five:** favourites, notes and study packs become one study pack per course in חומרי לימוד. The user picks files, they show at the top of the
  course, and each can have a short note. Copy link and keyboard shortcuts are left out: they add little.
- **Rules:** saved on this computer only; a course without a pack looks as today; a file that disappears from Moodle keeps its row and note; no note is lost by one click.
- **Spec:** [D6-STUDY-PACK.md](D6-STUDY-PACK.md). `ux-expert` dropped "open all": it can mark items as viewed and opens many tabs.
- **Code:** `lib/pack.ts` (saving, one list per Moodle address), rows in `lib/tabs.ts`, `entrypoints/dashboard/Pack.tsx` (stars, notes, focus). 394 unit and 17
  browser tests pass. Tried in the real window: stars, a note, reload, the remove question, a failed save. A pressed star stays in place. The test pack was removed again.
- **Known limits:** removing an older file from the open list at the very top of the page moves the list by one row. After several stars near the end of the page an
  empty strip can stay until a reload. Notes are lost when the extension is removed (no export).
- **User's decision (2026-12-24):** a pack file stays in the full list with a filled star.

## M8, packaging: done except CI (2026-12-24)
- **Audit of the whole repo** (`ponytail-audit`) found two bugs, both fixed: a click on an exam or grade notification opened the wrong tab (now `#tests`), and the popup
  used the computer's time zone (now Israel's, like the dashboard).
- **Zip:** `npm run zip` writes `.output/moodle-helper-0.18.0-chrome.zip`. Only the extension's own files. The 0.17.1 zip was tried in a clean browser: the settings open,
  no site access before the user allows it, no web requests, no errors.
- **Version:** 0.18.0 (0.9.0 plus the study pack, column titles, direct file links, hiding files, the reminder time, the side panel, the course filter, the check interval and all 12 UI ideas) until the last manual checks are done, then 1.0.0.
- **Only colman.ac.il (user, 2026-12-24):** the manifest allows no other site, and the settings refuse other addresses with their own message (`urlNotCollege`). The browser tests
  use `mock.colman.ac.il`, a made-up name that the test browser sends to this computer.

## How the dashboard works
- **`lib/tabs.ts`** decides where every item goes, with data only. The screens (`Tasks`, `Posts`, `Tests`, `Files`, `Week` in `entrypoints/dashboard/`) pick the words.
- **Addresses:** `#tasks`, `#posts` (`#posts/<topic>`), `#tests`, `#files`, `#week`; the old ones still work. All panels stay mounted, so typed input survives a
  switch. No element ID may equal a tab's address.
- **Messages:** list pages of the boards only. The topic comes from the title (`lib/moodle/topics.ts`), unclear titles go to כללי. A post is never opened (tests guard it).
- **Colours:** `lib/courseColor.ts` gives each course a slot, saved in `courseColors` and written only by `refresh()`.
- **Short names:** `lib/courseName.ts` drops the year and semester, and the lecturer only when מידע-נט has the same course name. For display and the שעת קבלה message, never saved.
- **Finished quizzes:** Moodle's course page gives quizzes no status. `markFinished` in `lib/moodle/tracker.ts` uses the homework list, which leaves out finished ones.
- **Files and search:** one call per course, loaded when the files tab opens and at most once a day. The query is never saved.
- **New marks:** `lib/moodle/changes.ts`, `useSeen.ts`. Moodle gives no date for files.
- **Test score from the files:** `lib/yedion/score.ts`. Limit: a sheet is matched by course code only, so another test's sheet of the same course would be accepted.
- **Grade alert:** `lib/gradeAlerts.ts`, at most every 6 hours, never shows the grade. Grades the dashboard already loaded are not announced.
- **Exam reminders:** `lib/alerts.ts`, 3 days before or the time chosen in the settings, only while מידע-נט is connected. Dates are as old as the last visit to the exam plan, and the reminder says so.
- **Calendar file:** `lib/calendar.ts`. Timed events have no end (the standard forbids an equal one, and none is known). Exam IDs have no date, so a moved exam keeps
  its ID. Exams of a disconnected מידע-נט are never exported.
- **שעת קבלה:** `lib/yedion/ask.ts`, `askNote.ts`. Opens the college's form and fills in the message; the user presses the site's own "ביצוע". The text is dropped after
  15 minutes, and only the date the form was opened is saved.
- **מידע-נט data** (lessons, exams, tests) is saved when the user opens those pages.

## Checking on the real sites
`node tools/browser.mjs --window-position=1540,60` opens a Chromium window with the extension (the position matters on the user's three screens). Rules are in CLAUDE.md.
- After `chrome.runtime.reload()` the extension stays off unless Developer mode is on in that profile. It is on now. Reload from the dashboard page, not from
  the first service worker: that one can belong to the college's site.
- To check the login, look at the address of the Moodle tab itself. An open dashboard keeps an old "updated" text.
- Mocks must copy the real page's timing, not only its markup: מידע-נט fills in the home page's lessons about a second after loading.

## Recon so far
Results are in [FEATURES.md](FEATURES.md). Raw output goes in `private/`, which is git-ignored.

| Script | Covers | State |
|---|---|---|
| `tools/m0-discovery.js` | Homework feed, error shapes | Done |
| `tools/recon.js` | Moodle calls, course contents, main pages | Done |
| `tools/moodle-deep-recon.js` | Moodle in depth: every course and activity type, grade and status columns, changes, Zoom and video pages, older years | Done. 9 courses and 50 pages, no errors |
| `tools/yedion-recon.js` | מידע-נט menu and viewing pages | Done: 8 pages and 4 query results. |

Rules for every recon script: the user runs it, it asks before opening pages, never submits forms, saves structure instead of values, and is reviewed before use.

The user asked (2026-12-23) that Claude gets site data itself, in its own browser window (above). The user only types the login.

## Waiting for the user
1. Reload to 0.18.0 and look at:
   - the popup: the next lesson and exam under the homework
   - the top line, the order of the messages, search, and the buttons הכול / ציונים / מבחנים קרובים
   - the side panel, opened from the popup: is the name עוזר Moodle above it?
   - "הסתרה" in חומרי לימוד, and whether the tabs and the file list are comfortable now
   - did Chrome show a notification for the new grade of 24 December?
   - the exam dates: מבחנים וציונים, "טעינת מועדי המבחנים"
2. Import the calendar file once into a new, separate calendar. Look at events without an end time, mixed Hebrew and English titles, and a second import.
3. Send one real שעת קבלה request. Done 2026-12-25.
4. Tell what happens with: the first homework reminder (late on 25 December), the number on the icon (from 26 December), the exam reminder (2 January 2027,
   does Chrome cut its text?), an overdue item, a new grade, and a Chrome restart.

**Restart of the test window, 2026-12-24, 19:56:** saved data, site access and the 30-minute alarm were there. The college login does not survive a restart, so no refresh was
seen. That window loads the extension anew at each start (the alarm was made again), so it does not prove what the user's Chrome does. The user logged in there again at
19:57. The next automatic check, due at 20:25:49, ran at 20:26:55 and refreshed the data, with nobody touching the extension.

**Looked for leftovers after 0.17.0:** no unused texts, exports or styles, and `npm audit` finds nothing.

Nothing else in the plan can be done without the user (checked again after 0.17.1, 2026-12-24): what is left are these checks, final grades (no number exists yet) and CI
(needs GitHub). Optional ideas nobody asked for yet: MILESTONES.md, the lines marked "Optional".

**Checked in the real מידע-נט on 2026-12-24, 13:55:**
- The grades list (ציונים ← רשימת ציונים, then "ביצוע") has 13 entries and still no number, so final grades (D4) keep waiting. Look again after the exams in January.
- The exam plan was read again: the same 14 rows as on 23 December, nothing added or moved.
- The timetable button leads from the login to the page with the lessons, and all 10 were read.

**Before the repo is ever shared or pushed:** the real names and e-mail addresses are out of git's history since 25 December (docs/SECURITY.md); scan the new commits again.

## Run it
```
npm install
npm run build      # then load .output/chrome-mv3 in chrome://extensions
npm test           # unit tests
npm run test:e2e   # real Chromium against a mock Moodle (first: npx playwright install chromium --no-shell)
```
From Windows, load `\\wsl.localhost\Ubuntu-24.04\home\<you>\Projects\moodle-extension\.output\chrome-mv3`. After each build, click the reload arrow on the extension's card.

## Where things are
| File | Job |
|---|---|
| `lib/moodle/moodleClient.ts` | Session, AJAX calls, retry, paging, typed errors |
| `lib/moodle/items.ts` | Moodle events to clean items; grouping and time left |
| `lib/tabs.ts` | Where every item of the dashboard goes |
| `lib/moodle/refresh.ts` | One full refresh, saved to `storage.local` |
| `lib/alerts.ts` | Icon number and reminders |
| `lib/settings.ts`, `lib/moodle/moodleUrl.ts` | Address, permission, reminders on/off |
| `entrypoints/background.ts` | Decides when to refresh |
| `entrypoints/popup/`, `entrypoints/options/`, `entrypoints/dashboard/` | The three pages |
| `tests/e2e/mockMoodle.ts` | Fake Moodle built from the fixtures |
| `tools/` | Console scripts the user runs on the real site |
| `docs/` | Plan, feature map and this handoff |
| `private/` | Raw captures from the real sites (git-ignored) |

## Things that are easy to get wrong
- מידע-נט: `innerText` misses the text of the grade cards. Use `textContent`. Tests, grades and exams show their data only after "ביצוע".
- The timeline feed hides finished work, so it is the only homework source. The calendar view brings finished work back.
- The feed also returns Zoom meetings.
- Overdue with `actionable: false` appears to mean submissions are closed, not that the work was submitted.
- API errors come back as HTTP 200 with `error: true`.
- A logged-out request redirects to the college login. `redirect: 'manual'` is what lets us recognize it.
- Raw events contain the live session key in `editurl`. Never store raw events.
- Calls send `nosessionupdate=true`, so background refreshes don't keep the login alive.
- A settings change during a refresh must trigger a second run (`updateAfterChange`). The browser tests caught this bug.
- Per-course grade pages fail in courses that hide the gradebook, and the grades overview is empty. Colman's grades are in מידע-נט.
- Only forums named הודעות or Announcements are opened for grade posts (all 8 boards on the real site are called לוח הודעות). Single-discussion and blog forums show whole posts on their main page, and Moodle doesn't tell students the forum type. Grade posts hold other students' data, so never open them.
- Moodle pages mix single and double quotes in their HTML. Read attributes with `attribute()` in `moodleClient.ts`. Public pages such as `/help.php` show the site's real format without a login.
- The captures in `private/` hold personal data. The folder is git-ignored; keep it that way.

## Decisions by the user
- Closed overdue work is collapsed. Zoom has its own section. One reminder, 3 days before.
- No Grades link.
- Always Hebrew, whatever Chrome's language is.
- Tabs by type, one short line on top as the only repeat, messages by topic and then course, one soft colour per course, grades split into tests and homework.
- Keep going step by step, ask only real questions, commit at the end of each step with a short summary.
- Strong model for planning and reviews, Sonnet for code, ponytail review after each piece of work.

## Not built
Tests against a real local Moodle.
