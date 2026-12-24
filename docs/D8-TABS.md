# D8: five tabs, one colour per course

Status (2026-12-24): decided by the user, the design is approved, all steps are built.

## Decided by the user

- Tabs by type: מטלות, הודעות, מבחנים וציונים, חומרי לימוד, מערכת שעות. Every item has one home. Inside a tab, items are grouped by course.
- One thin line above the tabs: next task, lesson and exam. It is the only repeat. (From 0.23.0 three cards instead, approved by the user on 2026-12-24.)
- Messages: topic first, then course.
- Each course has one background colour, the same in every tab. Tabs use colours that no course has.

## Data work

1. **All post titles.** `getForumPosts` drops every title that is not about a grade or a marathon. Keep all of them, as one `posts` list per course.
   Grade posts and marathons become filters over that list, not separate saved lists. The rule stays: only the list page is read, never `discuss.php`.
   Data saved by the older version has no `posts`: treat it as not checked, never as empty.
2. **New posts.** `findChanges` shows one unnamed row per board for other posts. With all titles known, each new post gets its own row.
   An ID that is not on the list page still falls back to the board.
3. **Topic from the title only.** One pure function, first match wins, unclear titles go to כללי. A test with real-looking titles, including ones that fit two topics.
4. **Files.** חומרי לימוד uses the list that search already loads (`loadSearchList`). It is one request per course, so load it when the tab is first opened,
   not on every refresh. Assignments, quizzes and boards are left out: they have their own tabs.
5. **Which course a מידע-נט row belongs to.** Exams and tests: drop the code number, then the Moodle name (without year and semester) must start with it.
   Lessons: drop the code and a leading "תר'", find the longest known course name (from exams and tests) that the title starts with, then the same rule.
   This is needed because lessons carry titles such as "גב'" and "עו''ד". No match, or two: neutral colour, never a guess.
   Tried on the real saved data (2026-12-24): 7 lesson, 6 exam and 6 test names, all with exactly one match. Without the exam plan, most lessons would not match.
6. **Course colour.** Saved per Moodle course ID, so a colour stays when courses are added or reordered.

## Order of building

1. Data (1 to 3, 5, 6) with unit tests. Nothing visible changes.
2. The new tabs and the line above them; move each existing piece to its home; remove the repeats.
3. Colours, popup and settings page.
4. `ux-expert` review, ponytail review, all checks, a look in the real window, commit after each step.

## Design (by `ux-expert`)

Pictures, page, CSS and tools: `private/looks/plan/` (`plan-he.html`, `plan.css`, `plan-gen.mjs`). Two variants: soft tint of the whole course block (recommended), or a strong name block.

- **Every tab:** one block per course, name at the right, items beside it (name on top when narrow). A course with nothing gets no block, only a line
  at the bottom. An unchecked course is never in that line.
- **"חדש"** mark on the item, "5 חדשים" on the tab, one button in the header marks everything as seen and then becomes undo. A fold with a new item says so.
- **Homes:** open, late and submitted work: מטלות. Graded work, exams, tests, score, calculator: מבחנים וציונים. Board posts, marathons, שעת קבלה button: הודעות.
  Files and search: חומרי לימוד. Lessons, Zoom, calendar file: מערכת שעות. CourseList, WhatsNew and GradePosts go away as sections.
  One amber line under the tabs names what was not checked. "ניתוק ומחיקה" of מידע-נט moves to the settings page.
- **Folded:** submitted work, closed late work, posts after the newest 3 per course (new ones always show), grades after the newest 4, all files, calculator, calendar file.
- **Colours:** nine course slots saved as `{courseId: slot}`, lowest free slot first, never by list order: #d556ce #1238bd #61c3f9 #751888 #2b9095 #5b8bff
  #734bdd #5d587d #a7a1b5. Tabs: warm folder tones. Red, amber and green only for status, always with words. The solid edge and the written name must
  stay: the tint alone is too weak for colour-blind users.
- **No matched course:** no colour, dashed frame, a note.
- **Also needed:** old addresses (`#next`, `#new`, `#courses`) lead to a new tab, the topic is in the address, real table meaning for the timetable, files loaded at most once a day.
- **Not drawn:** loading, login error, empty tabs, score form, office-hours panel, calculator, settings page.

## Step 2: where every item goes (data rules)

One pure module decides the home of every item, so "no repeats" and "nothing lost" can be tested without a screen. Input: the shown tracker, the homework
list (cache), lessons, exams, tests, scores, the file list, the "Seen" state, now. Output: per tab, course blocks with their items.

**Homework, from two sources.** The tracker has every assignment and quiz with status and grade. The homework list (timeline, 60 days) also has other
activity types and knows whether Moodle still accepts work (`actionable`). Join them by the module ID in the address, never by the event ID or the title.

| Case | Home |
|---|---|
| Has a grade (`statusLabel` is graded, or a grade with another status) | מבחנים וציונים: quiz in "מבחנים ובחנים", assignment in "מטלות" |
| Open (`isOpen`) | מטלות, soonest first, without a date last |
| Late, and the list says `actionable` | מטלות, "באיחור, אפשר להגיש", above the open ones |
| Late, and the list loaded but says it is closed or does not have it | מטלות, folded "באיחור, ההגשה סגורה" |
| Late, and the homework list could not be loaded at all | מטלות, on top, "לא הוגש, המועד עבר": we don't know whether it is still open |
| Submitted, no grade | מטלות, folded "הוגשו ומחכות לציון" |
| Quiz without a status: finished, or its date has passed and the list does not have it | מטלות, last fold "עוד מטלות". We don't know that it was submitted, so the text must not say so |
| Anything else, such as no status, no date and no grade | The same last fold. Never dropped |
| In the homework list, not in the tracker (another type, or the course failed to load) | מטלות, from the list alone |
| Zoom meeting in the list | מערכת שעות |

**The other tabs**

- Exams that are over disappear, as today.
- **An exam and its test row are one thing.** מידע-נט lists a coming exam also among the tests, long before it takes place (seen on real data for every course).
  While the exam is ahead, a test row with the same course, name and sitting is not listed again. If that row already has a file or a numeric grade, the
  exam row shows them. When the exam's day is over, only the test row is left.
- **A lesson and its Zoom meeting are one thing.** A meeting that overlaps a lesson of the same course becomes that lesson's Zoom link, next to the room.
  Only a meeting without a lesson gets its own slot (real data: the same course has both, every Friday).
- **Quizzes given as assignments.** An assignment whose title starts with בוחן, מבחן, בחינה or מבדק (with or without ה) belongs to "מבחנים ובחנים" when graded. Moodle's
  own quizzes always do, whatever their title.
- **Week columns.** Only days within 7 Israel calendar days from today are columns, the rest go to "later". With nothing in those days, the next days that have lessons are the columns.
- A grade can be a word, such as "הוגש". It counts as graded, and is shown as plain text without "ציון".
- A lesson, exam or test finds its course with `findCourse`. No match: its own block, without a colour.
- A new file that is not in the saved file list yet comes from the changes, so it still shows. Files already shown as new are not listed again above the fold only;
  inside "כל החומרים" everything is listed, because the fold is the full list.
- A new post that is not on the list page keeps its board row ("הודעה חדשה בלוח ההודעות").

**New marks.** `whatsNew` rows carry the item's ID in their key (`due-`, `grade-`, `post-`, `file-`). The mark and the count go to the tab where the item lives:
a moved deadline of graded work counts nowhere twice. The sum of the tab counts must equal the number of marked items.

**Failures.** The tracker, the homework list and מידע-נט fail separately, and one failure must not hide the others. "אין ..." may be said only about a course that
was really checked. Data of an older version (`posts` missing) counts as not checked.

**Tests this needs:** every activity of a mixed course appears in exactly one place; each row of the table; both sources failing alone; an unmatched name; the
sum of the counts; the old addresses.

## Topics, tried on 43 real titles (2026-12-24)

First match wins: שינויי מועדים, ציונים, מרתונים ותגבורים, עזרה ושעות קבלה, then כללי. No wrong grade, marathon or help title.

- Missing rule: "היום לא מתקיים שיעור" must be שינויי מועדים.
- 9 titles are about preparing for quizzes and tests. Extra topic after the others: הכנה למבחנים (בוחן, בחנים, מבחן, בחינה).
- About 15 more are weekly "what is in this unit", lesson and exercise posts. Extra topic, last: שיעורים ותרגול. Then only the welcome posts stay in כללי.
- Students cannot post on the five boards that were checked, so no classmates' titles are saved. One course has an empty board.
- Course 1040 calls its board "לעדכונים השוטפים" on the course page: check whether `BOARD_NAME` finds it by its real name.

## Approved by the user (2026-12-24)

- Soft course colours.
- **Grades are divided:** in מבחנים וציונים, every course block has two labelled groups, "מבחנים ובחנים" (exams, tests from מידע-נט, Moodle quizzes) and
  "מטלות" (graded assignments). A group with nothing is not shown. Graded work leaves the מטלות tab.
- Both extra message topics: הכנה למבחנים and שיעורים ותרגול.
