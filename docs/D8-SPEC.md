# D8, step 2: screen spec

By `ux-expert`, 2026-12-24, from the approved pictures (`private/looks/plan/`, values in `plan.css` there; only the soft variant is built, without the
`[data-fill='strong']` rules). Decisions and data rules: `D8-TABS.md`. Where the two differ, `D8-TABS.md` wins.

## Page, top to bottom (all must)
1. `header`: `h1`, `span.muted` (update time), button `newSeen` (only when something can be marked; becomes `newUndo`), button `refresh`.
2. `nav.now[aria-label=lineLabel]`: up to three links, to `#tasks`, `#week` and `#tests`.
   - Order inside: `span.muted` (type), late pill (task only), `span.dot.cN`, `span.txt` with bold time and then the name.
   - Leave out a part that has no data. The row stays 32px high, so nothing jumps.
   - If work is late but no task is next, show only the pill.
3. `nav.tabs`: `#tasks`, `#posts`, `#tests`, `#files`, `#week`, then `span.count` ("8 חדשים", "1 חדש").
4. Notices, in this order: login or network error, then the amber line.
   - The amber line is `alertPartial` plus every unchecked course as a link to Moodle.
   - If none could be checked, show the sentence alone.
   - Add `alertYedionNext` and `alertYedionTests` when they apply, except in the tab that shows the full notice.
5. Five `div.panel` with a hidden `h2.sr` naming the tab. All stay mounted, as today.

**Course block, the same in every tab**
```
section.group.cN
  div.name   h2 > a (Moodle course page), then optional extra
  div.body   ul > li.row > div (title) · div (middle) · div (end) · div.under (optional, full width)
             details > summary
```
- **No matched course:** `section.group.none`, a plain name without a link, and `courseUnknown` under it.
- **Course that failed to load (`failed`):** a block with `span.pill.warn` `courseNotLoaded` under the name and `courseFailed` in the body, in מטלות only. In other tabs the amber line covers it.
- **Course with nothing in this tab:** no block, only its name in the line at the bottom. Never list an unchecked or failed course there.

## Tabs

### מטלות
- **Course order:** late work first, then nearest open deadline, then courses with only folds.
- **Row:** title (plus "חדש", and under it `newDeadline`. `newWas` old date), date, time left.
- **Time left:**
  - Late and Moodle still accepts it: `pill.bad` "! " + `group_overdue`
  - Late and not known whether it is accepted: `pill.bad` "! " + `statusPastDue`
  - 3 days or less: `pill.warn` "◷ בעוד 3 ימים"
  - Otherwise plain text
- **Folds, in this order:**
  1. `group_closed (n)`
  2. `tasksSubmitted (n)`
  3. `moreIn` + "מטלות (n)", for anything else, such as an old quiz with no status
- Work with a grade is not here. An open or ungraded quiz is.

### הודעות
- **Filters:** `nav.bar.topics` with eight `a.chip`.
  - Order: הכול, שינויי מועדים, ציונים, הכנה למבחנים, מרתונים ותגבורים, שיעורים ותרגול, עזרה ושעות קבלה, כללי.
  - They fit on one row at 1100 and three rows at 400.
- **Empty topics stay visible, without a number.** Filters that come and go would move the others and could remove the chosen one.
- **Course order:** newest post first.
- **Row:** title, topic name (only under הכול), post date.
- **Visible per course:** the newest 3, up to 5 if they are new. A marathon dated today or later always shows, on top of that. The rest is in `postsOlder (n)`.
- **Fold with new posts:** add `span.new` "1 חדש" or "2 חדשים" to the summary.
- **Marathon:** under the title, `marathonOn` date. `nextMarathonsHint`. Without a date: `nextDateInPost`.
- **עזרה ושעות קבלה:** every course appears except לומדות, with button `askButton` under its name and `askLast` below it. The panel (`div.panelbox` inside `role=status`) opens at the top of that course's body. Courses without help posts show `topicEmpty`.

### מבחנים וציונים
- **Two groups per course:** `div.part` > `h3` + `ul` + folds. First `partTests`, then `partTasks`. No box around them, only a thin line between. Leave out an empty group.
- **מבחנים ובחנים:**
  - Next exam: name and sitting, `nextWhere` room or `examNotSet`, date, days left. Other sittings go in `nextMoreExams (n)`.
  - Then the results: tests from מידע-נט (today's "useful first" order), then graded Moodle quizzes, newest first.
- **מטלות:** graded assignments, newest first.
- **Fold:** 3 results visible **per group**, instead of 4 per course. New ones, and tests whose appeal date has not passed, always show on top of that. The rest: "עוד מבחנים ובחנים (n)" or "עוד מטלות (n)".
- **Grade:** `pill.ok` "✓ ציון 90 / 100". Without a numeric grade, the site's own text (such as "טרם") in plain muted text.
- **Test row:** `columnAppealBy`: date under the name. Buttons `fileNotebook`, `fileSolution`, `scoreOpen` at the end.
- **Score form:** in `div.under` of that row, as `form.panelbox`. The error sits above the buttons and the wrong field gets a red 2px border.
- **Result:** `div.result`: `span.pill.plain` score, correct answers and `scoreUnofficial`, button `scoreRemove`.
- **Course order:** next exam first, then newest result, then unmatched courses.
- **Bottom:** `testsNone` names, `testsReadAt`, `averageHint` with link, then the calculator fold.

### חומרי לימוד
- Search on top, with today's texts.
- Up to 5 new files per course, then `filesAll (n)`. Mark the summary if more new files are inside.
- Inside the fold, one `div.sect` per Moodle section, with the file type written after each link.
- **Course order:** with new files first, then by name.

### מערכת שעות
- `div.days.dayhead[aria-hidden]` has one column per day that has a lesson, at most 7. Set `--n` on it and on every `ul.days`.
- Each lesson is `li.slot` with `--d` (its column). It holds its own `span.day`, hidden on wide windows, so screen readers hear the day with every lesson. No table is needed.
- Two lessons of one course on the same day share one `li`.
- **Running now:** `span.pill.now-on` `meetingNow`. The thin line shows the same words.
- **Course order:** next lesson first. Under the name: היום, מחר, בעוד 3 ימים.
- Zoom meetings appear as lessons, with "Zoom" in place of the room.
- **Bottom:** `testsReadAt`, then the calendar fold.

## States
| State | What to show |
|---|---|
| First load | `loading` in the button, in each part of the thin line and in one box per tab. No counts, no "mark as seen" |
| Refresh with saved data | Saved data stays, only the button changes |
| Logged out | Box: `notLoggedIn` in bold, `savedData`, link styled as a button `openMoodle`. Saved data stays below |
| Logged out, nothing saved | Same box without `savedData`. Moodle tabs show `coursesNotLoaded`, never an empty text |
| Empty tab, everything checked | `noHomework` + `tasksGraded`; `postsEmpty`; `testsEmpty`; `filesEmpty`; `nextNoLessons` |
| Empty tab, something unchecked | No empty text for those courses. The amber line stays |
| Not connected, מבחנים | Box with `testsConnectHint` and `testsConnect`. Moodle grades stay below |
| Not connected, מערכת שעות | Box with `weekConnectHint` and `testsConnect`. Zoom meetings and the calendar fold stay below |
| Connected, page never opened | Same box with `testsOpenHint` and `nextExamsHint`, or `nextLessonsHint`, plus `testsOpenYedion` |
| Old or unreadable מידע-נט data | Existing full notices (`nextOld`, `nextUnreadable`, `testsUnreadable`, `nextLessonsPast`, `nextExamsPast`) at the top of the tab |

**Settings:** a new middle section `settingsYedion`.
- Connected: `pill.ok` "✓ " + `yedionConnected`, then `yedionDeletes`, then button `testsDisconnect`, linked to that text with `aria-describedby`.
- Not connected: `testsConnectHint` and `testsConnect`.

## New and changed texts
**New**

| Key | Text |
|---|---|
| tabTasks | מטלות |
| tabPosts | הודעות |
| tabFiles | חומרי לימוד |
| tabWeek | מערכת שעות |
| lineLabel | הבא בתור |
| lineLesson | שיעור |
| lineOverdue | באיחור |
| newMark | חדש |
| newCount | חדשים |
| tasksSubmitted | הוגשו ומחכות לציון |
| tasksNone | אין מטלות: |
| tasksGraded | מטלות שקיבלו ציון נמצאות בלשונית: |
| topics | סינון לפי נושא |
| topicAll | הכול |
| topicDates | שינויי מועדים |
| topicGrades | ציונים |
| topicPrep | הכנה למבחנים |
| topicReview | מרתונים ותגבורים |
| topicLessons | שיעורים ותרגול |
| topicHelp | עזרה ושעות קבלה |
| topicGeneral | כללי |
| topicEmpty | אין הודעות בנושא הזה. |
| topicHint | הנושא נקבע לפי הכותרת בלבד, ולכן הודעה עם כותרת לא ברורה נמצאת ב״כללי״. |
| postsOlder | הודעות קודמות |
| postsNone | אין הודעות: |
| postsEmpty | אין הודעות בלוחות של הקורסים. |
| marathonOn | מתקיים: |
| partTests | מבחנים ובחנים |
| moreIn | עוד |
| testsNone | אין מבחנים או ציונים: |
| testsEmpty | אין עדיין מבחנים או ציונים. |
| courseUnknown | לא נמצא קורס מתאים ב-Moodle |
| filesAll | כל החומרים |
| filesNone | אין חומרים: |
| filesEmpty | לא נמצאו חומרים בקורסים. |
| weekConnectHint | כאן אפשר לראות את השיעורים והחדרים שמופיעים במידע-נט. |
| settingsYedion | מידע-נט |
| yedionConnected | מידע-נט מחובר. |
| yedionDeletes | הניתוק מוחק מהתוסף את המבחנים, השיעורים, חישובי הציון ותאריכי הבקשות לשעת קבלה. במידע-נט עצמו לא נמחק דבר. |

- **Changed:** `openDashboard` becomes "כל המטלות, ההודעות והציונים".
- **Reuse, no new key:** "מטלה" is `type_assign`, "מבחן" is `columnTest`, the label of the second grades group is `tabTasks`.
- **Remove once unused:** texts of WhatsNew, GradePosts, WhatsNext and CourseList. Search for each key first.

## Topic rules

Built in step 1: `lib/moodle/topics.ts`. The order on screen differs from the order of matching.

## Keyboard and focus
**Must**
- **Filters are links** (`#posts/grades`) with `aria-current="true"`, inside a labelled `nav`. Back, reload and Ctrl+click then work.
- **Changing a filter** keeps focus on the filter and does not scroll. Today's `useTab` scrolls to the top and moves focus on every address change: do that only when the tab itself changes.
- **Changing tab** works as today: focus stays on a clicked tab, and moves to the panel when the link was elsewhere, such as the thin line.
- **Old addresses:** `#next` and `#courses` open מטלות, `#new` opens הודעות. An unknown topic opens הכול.
- **Folds** are native `details`. A refresh must not close an open one, so give blocks and rows stable keys.
- **Focus stays clear of the tabs:** keep `scroll-padding-block-start: 5.5rem`.
- **Score form:** first field gets focus, Escape cancels, an error focuses the wrong field, and closing returns to the button. All as today.
- **בקשת שעת קבלה:** focus stays on the button and the panel is announced.
- **"סימון הכול כנצפה":** the same button becomes undo and keeps focus. Announce `newSeenDone` in a hidden `role=status`.

**Should**
- Use `aria-label` with the course name on repeated buttons, for example "בקשת שעת קבלה: סטטיסטיקה א".
- Announce the number of posts after a filter change, in a hidden `role=status`.
- In high-contrast mode, underline the current tab and filter, and give `.group` a border.

**Nice**
- Remember open folds while switching tabs. This happens by itself if panels stay mounted.

## Added by the main session

- **File button in Hebrew (must):** Chrome's own file field follows Chrome's language. Hide it visually (it stays focusable and labelled) and show our
  button with `fileChoose` "בחירת קובץ" and the chosen name, or `fileNone` "לא נבחר קובץ". Focus ring, Enter and Space, the error state and `required` keep working.

## Must keep
- The solid 7px edge and the written course name. The tint alone is too weak for colour-blind users.
- `bdi` around every name, title and number, and `dir="ltr"` on times and "90 / 100".
- Red, amber and green only for status, always with words.

**Lowest contrast, dark / light:** text 4.99 / 5.55, button borders 3.24 / 3.54.
