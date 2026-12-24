# Design guidance for the 12 UI ideas

From `ux-expert`, 2026-12-24, before coding. The ideas and versions are in [UI-IDEAS.md](UI-IDEAS.md).

**Verdict: all 12 can go in, with the limits below.** Together they are too much only in חומרי לימוד (11) and in the popup (12), so both get strict limits.

**Two corrections to my earlier review**
- **5:** the line "כל החומרים" is already clickable across the row (`summary` fills it). Nothing shows that, so it needs a hover look, not new click code.
- **4:** `ExamRow` shows `exam.room` as it is, so מידע-נט's own "טרם נקבע" counts as a room. Use `knownRoom()`, or the "once" rule never works.

# Step A (0.15.0)

## 1. Top line (`Line` in `App.tsx`)
**Must**
- **Lesson:** `מחר, 08:00 · course, room`. If it is running, "מתקיים עכשיו" without an hour.
- **Exam:** `בעוד 12 ימים, 16:00 · course` when `timed`, otherwise only the day. Put day and hour together in the `<b>`.
- **Task:** opens `task.entry.url` in a new tab (`target="_blank" rel="noreferrer"`), with the full title as `title`.
- **Late mark:** "! 2 באיחור" must be its own link to `#tasks`. Inside the task link it would open the wrong thing. So the task cell is a `<div>` with two links.

```css
.now {
  grid-template-columns: minmax(16rem, 1fr) auto auto; /* the task title gives way first */
}
.now a {
  display: flex;
  align-items: center;
  gap: 7px;
  min-inline-size: 0;
  min-block-size: 32px;
  text-decoration: none;
}
```
Remove `justify-content` there. The one-column rule at 48rem stays.

**Leave out:** an hour for the task, and an "opens in a new tab" sign.

## 3. Grades (`Grade` in `Tests.tsx`)
**Must**
```tsx
<span class="grade"><Cap k="columnGrade" /><b><bdi dir="ltr">95 / 100</bdi></b></span>
```
```css
.grade { white-space: nowrap; }
```
`Cap` already gives "ציון:" on narrow windows and to screen readers. The same look for every grade. Keep the calculated score as it is: the "חישוב: 60" pill and "לא ציון רשמי".

## 4. Exams
**Must**
- Date and time in `<b class="exam-date">`; days left stay under it.
```css
.exam-date { color: var(--text); font-weight: 600; }
```
- **Once:** if there are at least 2 future exams and none has a room, hide "מיקום" on the rows and show one line above the column titles. Count the exams inside folds too.
  - `examNoRooms`: **לפי הקריאה האחרונה ממידע-נט, עדיין לא נקבעו חדרים למבחנים. כדאי לבדוק שוב לפני המבחן.**
  - `<p class="rooms">`: normal text colour, `margin-block-start: 12px; font-size: 0.875rem;`
- **Otherwise:** every row says its room or "מיקום: טרם נקבע".
- **`Calendar.tsx`:** same rule, with the line under the heading "מבחנים". Don't change the text inside the downloaded file.

**Should:** an exam within 3 days without a room also says so on its own row.

## 5. Files
**Must**
```css
summary { border-radius: 4px; }
summary:hover { background: color-mix(in oklab, var(--text) 7%, transparent); }

/* Titles keep their place, so opening a course moves nothing. */
#panel-files:not(:has(details[open] .row, .body > ul > .row, .pack .row)) .colhead,
#panel-files:not(:has(.body > ul > .row, .pack .row)) .cols > :nth-child(2) {
  visibility: hidden;
}

@media (min-width: 48.01rem) {
  .sect .row { grid-template-columns: minmax(0, 1fr) var(--w3, 13rem); }
  .sect .row > :nth-child(2) { display: none; }
}
```
"נושא בקורס" then shows only when a row fills that column.

## 6. Settings
**Must:** a `<button type="button" class="quiet">` with the existing text "הגדרות" (`settingsPageTitle`), which calls `openOptionsPage()`.
- **Dashboard:** last in the header, after "רענון".
- **Popup:** the last line, under "הקורסים שלי".
- **Panel:** leave out. The popup is one click away, and setup problems already show a settings button there.
```css
.quiet { border-color: transparent; background: transparent; font-weight: 400; }
```

## 7. Names of the folds
**Must**
- **In מטלות:** `tasksOther` = **בוצעו או בלי מצב הגשה**. "הסתיימו" could be read as "the deadline passed", but these are quizzes the student already did.
- **In מבחנים וציונים:** `tasksOlder` = **מטלות קודמות**. It is shorter and matches "הודעות קודמות".
- Leave "עוד מבחנים ובחנים": those are not always older.

## 8. Zoom row
**Must:** shorten only when all of this is true:
1. The title, after an optional "קורס ", starts with the short course name.
2. The rest has only comma-separated parts, each one a semester or year ("סמסטר" or "סימסטר", א/ב/קיץ, תשפ"ז or 2027) or "מרצה" with up to 4 words made only of letters.

Anything else, such as "תגבור", a dash or a number, keeps the whole title. When shortened: the title is the short course name, the second line has only the date, and `title` holds the full title. Put it in a small function with unit tests.

# Step B (0.16.0)

## 2. Messages
**Must**
- **In a course:** events of today, then new ones, then the rest. Newest first inside each.
- **Courses:** the same order. `Posts.tsx` sorts the blocks again by date, so it must use the same comparison.
- **Nothing moves after "seen":** remember every message that was new since the page loaded (a `Set` in a ref) and use it both for the order and in `splitPosts`. Otherwise rows would jump into the fold. The mark itself goes away. A reload resets it.
- **Known limit:** a "הודעה חדשה בלוח ההודעות" row disappears after "seen", as today.
- **"חדש" mark, everywhere:**
```css
.new { border-color: var(--ink); background: var(--ink); color: var(--on-ink); }
```
- **Tab mark:** before the count, when a dated event is today. It stays all day, also after "seen".
```tsx
<span class="is-today"><span aria-hidden="true">◷</span> <span class="word">היום</span></span>
```
```css
.is-today {
  padding-inline: 7px;
  border-radius: 99px;
  background: var(--warn-bg);
  color: var(--warn);
  font-size: 0.75rem;
  white-space: nowrap;
}
```
At 48rem and below hide `.word` the way `.sr` does, so the tab doesn't grow. Don't use the class `count`: the browser tests count those.

**Should:** in `marathonDate`, when a title has no date but says "היום" or "מחר", use the posting day or the day after. Without this, today's marathon in the pictures gets no mark.

## 9. Search
**Must**
- **When:** results replace the list from 2 letters, when `search()` answers. With one letter the list stays.
- **The list:** wrap the column titles, blocks and foot in `<div class="files-list" hidden={searching}>`. Don't unmount it, so folds and typed notes stay. Move the column-title rules of idea 5 from `#panel-files` to `.files-list`.
- **Order on the page:** search box, "הרשימה עודכנה" line, status, notices, results. The update line then never jumps. Hide only "הצגת מוסתרים" while searching.
- **Results:** `ColHead` (שם / נושא בקורס / סוג), then a `Group` per course with `Row`s. Courses come in the order of their first hit, which puts the best match first.
- **A course that matches by name:** no row, because its heading is already the link. Its block gets the line `searchCourseHit`: **שם הקורס מתאים לחיפוש.** It still counts as a result.
- **"נפתח דף הקורס":** the small line under the name.
- **מידע-נט screens:** a neutral block of their own, first, with the heading "מידע-נט". They are at most 3 rows. Don't use `Group` without a course: it would say "לא נמצא קורס מתאים".
- **Enter:** focus the first `.row a`, or the course heading when there are no rows.
- **Name column:** results have no star, so remove the 32px offset from their titles.
- Keep the limit of 20 and all "not checked" notices.

**Leave out:** stars and "הסתרה" in results.

## 10. Buttons in מבחנים וציונים
**Must**

| Address | Text | Shows | Course order |
|---|---|---|---|
| `#tests` | הכול | as today | as today |
| `#tests/grades` | ציונים | tests, quizzes and assignments with their files and calculated scores, also without a grade yet | newest result first |
| `#tests/exams` | מבחנים קרובים | future exams only, without a fold or the inner heading | soonest first |

- Same chips as the topics, with row counts. `testsFilter`, for screen readers: **סינון מבחנים וציונים**.
- An exam whose test already has files or a grade shows in both filters.
- **Notices about unreadable or old data: in every view.** The hint box for tests is not needed under "מבחנים קרובים", nor the one for exams under "ציונים".
- The room line shows in "הכול" and "מבחנים קרובים". The average hint shows in "הכול" and "ציונים". The calculator stays in all three, so typed numbers survive.
- Third column title: empty under "מבחנים קרובים", unless a row has files or a grade.
- The line at the bottom, instead of the course names:
  - `testsOnlyGrades`: **מוצגים רק קורסים שיש בהם ציונים או מבחנים שנבדקים.**
  - `testsOnlyExams`: **מוצגים רק קורסים שיש להם מבחן קרוב.**
- Empty: `gradesEmpty`: **לא נמצאו ציונים.** `examsEmpty`: **לא נמצאו מבחנים קרובים.**
- Changing the filter keeps focus and scroll, and announces the number of results, as in the topics.

**Should:** link straight to the right filter: the exam in the top line and the exam reminder to `#tests/exams`; the grade notification and the link at the bottom of מטלות to `#tests/grades`.

**Leave out:** new grades first (it needs the same "don't move" care), and keeping an unfinished score form when the filter changes.

# Step C (0.17.0)

## 11. Recently added files
**Must**
- **Saving:** a `seen` date on the `SearchItem` itself, set in `loadSearchList` when the file is not in that course's older list, and carried over afterwards. The older list is the starting point.
- **No date** when the course has no older list, or its older list came from a failed load. Otherwise a whole course would look new.
- **One list, no repeats:** today's "new" rows move into this part.
  - Heading `filesRecent`: **נוספו או עודכנו לאחרונה**. Moodle's "new" also covers updated files, so "נוספו" alone could be false.
  - Contents: new files, plus files first seen in the last 14 days. New ones first, then by date.
  - **3 per course, up to 5 when they are new.** Without this limit the tab becomes messy again.
  - Not starred files (they stay in "ערכת לימוד" with their mark) and not hidden ones.
- **Place:** first in the course, above "ערכת לימוד", with the same small heading.
- **Under the name:** `fileFound`: **נמצא לראשונה ב-24 בדצמ׳**. Never "הועלה" or "נוסף ב-". A row without a saved date has no such line.
- **Empty:** show nothing, no heading and no text.

**Weak point:** the list loads only when the student opens this tab. After three weeks away, everything says it was found today. That is true but less useful. Checking daily in the background would fix it, at one call per course per day. I'd start without it.

## 12. Next lesson and exam in the popup and panel
**Must**
- **Place:** after the homework groups, instead of today's Zoom section. Homework stays first.
- **At most two rows,** each under its own heading: `nextLesson`: **השיעור הבא**, `nextExam`: **המבחן הבא**.
- **Lesson and Zoom are one row.** Use the same merging as `buildTabs` (`line.lesson`), not new code. When the next item is only a Zoom meeting, the heading is "מפגש Zoom הבא", as today.
- **What disappears:** a Zoom meeting later than the next lesson no longer shows until its turn comes. That matches the top line of the dashboard.
- **Row:** same `.item` and course colour.
  - Title: the short course name.
  - Side: "מחר", or "◷" with the orange mark for an exam within 3 days, or "מתקיים עכשיו".
  - Second line: date and hour · room · Zoom, only what is known.
- **Click:** the Zoom activity when there is one; otherwise `#week` for a lesson and `#tests/exams` for an exam.
- **Exam within 3 days without a room:** add "החדר טרם נקבע".
- The course filter doesn't touch these rows.

**When data is missing**

| State | Show |
|---|---|
| מידע-נט not connected | Only the Zoom row, as today. No invitation to connect |
| Connected, never read | One quiet line that links to the tab: "מערכת השעות עוד לא נטענה." or `examsMissing`: **מועדי המבחנים עוד לא נטענו.** |
| Saved lessons or exams are all over | "השיעורים שנשמרו כבר עברו. לעדכון, צריך לפתוח את דף הבית של מידע-נט." or "כל המבחנים שנשמרו כבר עברו.", and the Zoom row if there is one |
| Old (lessons 7 days, exams 30) or unreadable | The rows, and one amber notice under them: "המידע לא עודכן לאחרונה. ייתכן שמועד או חדר השתנו." with "לפרטים" |

The notice is needed because "עודכן עכשיו" in the header is only about Moodle.

# What could get worse together
- **Files:** recent files, study pack, full list and search in one tab. The limit of 3 and "nothing when empty" keep it clean. If it still looks busy with the real data, show 2.
- **Marks:** use the filled "חדש" and the orange "◷" only for new and soon.
- **Popup:** homework must still start at the top, with nothing new above it.

# Pictures
Dark is the user's own mode, so dark unless noted.

**Step A**
1. מטלות at 1440, 1000 and 400: long task title, with the hours; once with late tasks.
2. מבחנים at 1440 (dark and light) and 400: grades, a calculated score, no rooms at all; once with some rooms.
3. Files at 1440: all closed, one course open, hover on a line.
4. Popup at 360, dark and light: Zoom row and "הגדרות". Dashboard header at 400.
5. The calendar part at 1440.

**Step B**
1. הודעות at 1440 and 400: event today and new messages; then right after "seen".
2. Search at 1440 (dark and light) and 400: several courses, a course name, a מידע-נט screen, no results.
3. מבחנים at 1440: both filters; at 400: "ציונים"; one empty filter; one with an old-data notice.

**Step C**
1. Files at 1440 (dark and light) and 400: recent, new and starred files in one course; and a course with nothing recent.
2. Popup at 360 (dark and light) and panel at 320: lesson with Zoom and exam; Zoom only; never read; old data; lesson running now.

**Not checked:** I read the code but rendered none of this CSS. The `:has()` rules and the new grid of the top line need a look in a real window first.
