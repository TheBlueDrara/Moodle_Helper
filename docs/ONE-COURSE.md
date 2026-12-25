# One course at a time (dropped)

**Dropped by the user on 2026-12-25: do not build.** Course cards that open on a press do most of it. Kept only as a record.

Feature 5 in [BACKLOG.md](BACKLOG.md), approved by the user on 2026-12-24: all tabs show one course until "כל הקורסים". No new data, permission or request. Built after 0.25.0.

## Rules

- **One control for all five tabs,** between the top cards and the tabs: a native `select` with "כל הקורסים" first, then the Moodle courses by name. It is the only place that names the filter.
- **Never saved, and not in the address.** A reload, a new tab, or a link from the popup or a notification starts with all courses. It stays when the tab, topic, view or date changes, and after a refresh.
- **Always visible:** while a course is chosen the control looks clearly different on every tab, and a button beside it goes back to all.
- **Late work is never hidden.** In מטלות, other courses with late work stay under the chosen one, with their late rows only. The top card keeps counting all late work on every tab, and its link leads there.
- **The top cards stay whole:** what comes next in all courses, each with its course's name. The icon, the reminders, the popup and its own filter don't change.
- What else is hidden is said once, beside the control: how many new items the other courses have, and whether one of them has an event today. With neither, nothing is said.

## What each part does

| Part | With a course chosen |
|---|---|
| Number and "today" on a tab | Of the chosen course, so they match what is inside |
| מטלות | Its tasks, and late rows of the others. Own tasks the same way |
| הודעות | Topics and the date filter work inside the course, and their numbers count only it. Clearing one filter does not clear the other. Under עזרה ושעות קבלה, only its buttons |
| מבחנים וציונים | Its exams, tests and grades, in each view. The calculator under them stays |
| חומרי לימוד | Its files, study pack and hidden files |
| מערכת שעות | Its lessons and Zoom meetings. Day columns only for days that have one |
| Calendar file | All courses, and it says so: a file with missing deadlines would do harm |
| Notices about loading or old data | As without a filter |

- **Items without a matching Moodle course** (exams, tests and lessons of מידע-נט) stay, after the chosen course: they may be its own. They already carry "לא נמצא קורס מתאים ב-Moodle".
- **Search** looks in the chosen course. If the other courses have results too, a line says so, with a button that shows all courses and keeps the typed words. מידע-נט screens are found as today.
  A course that failed to load is named only if it is the chosen one.
- **"סימון הכול כנצפה" is not shown** while a course is chosen: it marks all courses, also what is hidden. It is back with all courses, and so is its undo.

## Links that lead to another course

- A top card's lesson, exam or own task of another course turns the filter off and opens its tab, or the tab would not show what was pressed. An entry without a matched course needs nothing: it is shown.
- The late link keeps the filter. Links to Moodle, topics, views and notices keep it too.
- The panel of a lecturer request (0.20.0) or an own task's form may be open in a course that is now hidden. Its text is kept.
  A button that would move the focus to it turns the filter off first.
- An own task saved for another course than the chosen one also turns the filter off, so it does not vanish. A new one starts with the chosen course.

## Code

**`lib/tabs.ts`**

- `Input.only?: number`. `buildTabs` still builds everything; the filter is applied in one place at the end, `tab()`: blocks, `empty` and `count` of the chosen course, plus blocks without `course`.
- `line` keeps coming from all blocks. After the filter: in `tasks`, the other blocks with `late`, with their other lists empty and without `failed`. Their new marks count among the hidden ones only when their row is hidden.
- `week`: the days and the split into `lessons` and `later` come from the slots that are shown. Otherwise `startOn` in `Week.tsx` finds no slot for a day and the page breaks. `line.lesson` then comes from all slots.
- `hidden: { fresh: number; today: boolean }` in the result: new items of all tabs together that are not shown, and an event today (`eventToday`) among them.

**`App.tsx`**

- `only` in `useState`. It counts only while that course is in the tracker's list and there are at least two courses; otherwise it goes back to all, as `useCourseFilter` does. During the first load, or without courses: no control.
- `courses` for the tabs is the chosen course alone. `Tasks`, `Posts`, `Tests` and `Files` compare its length with `empty` before they say "nothing". `unchecked` and `Calendar` keep the full list.
- The change of course does not scroll and leaves the focus on the select. The button for all courses moves the focus to the select. A link that clears the filter moves the focus as any change of tab does.

**`Search.tsx`:** `courses` is the chosen one; a second `search()` over the others only answers whether there are results. The words stay, because the component stays mounted.

**`Week.tsx`:** `state` and the notices still look at all lessons. "No lessons" must also work when only the chosen course has none.

The popup's `CourseFilter.tsx` is not reused: it counts open homework, hides itself on short lists and lives in another page. Its look and texts "קורס", "כל הקורסים" and "הצגת כל הקורסים" are.

## Edge cases

- Chosen course with nothing in a tab: one short text that is about this course. Today's empty texts speak of all courses ("אין הודעות בלוחות של הקורסים"), and "אין מטלות פתוחות" would be wrong above late work of others.
- Chosen course that failed to load: its own notice, never "nothing".
- A course whose Moodle page is gone (study pack or own tasks only) can't be chosen. It shows under all courses, and its late own tasks always.
- A refresh that removes the chosen course: all courses, and the status line says so.
- Changing the course closes folds and drops an unfinished score form of the hidden courses, as the views of מבחנים וציונים already do. Notes that are being written are kept in `usePack`, and still warn before leaving.
- `held` in `Posts.tsx` and `kept` in `Files.tsx` need nothing: hidden rows were not on screen.

## Left out

Choosing by a press on a course's name (it opens the course in Moodle), several courses at once, remembering the choice, a filter for the calendar file, marking one course as seen, a link between this and the popup's filter.

The design below was decided after 0.26.0 and wins over anything above that differs.

## Design by `ux-expert`, 2026-12-25

From the plans and code only; no pictures exist yet.

### Is it still needed?
Much less than when it was approved. Inside a tab, pressing a card already shows one course. What is left is going through all the tabs for one course, for example before an exam. So:
- **Ask the user once before coding:** "Now that a course opens on a press, do you still want all tabs to show one course?" If not, drop 0.30.0.
- **If yes, build the version below.** It has no permanent `select`, so the screen gets nothing new until the filter is used. It replaces "One control for all five tabs" in the plan.

### 1. The control
**Turning on:** a quiet button in the open card, on the line of `פתיחת הקורס ב-Moodle`:
- Text `רק הקורס הזה, בכל הלשוניות`; `aria-label` the same words, then `: <course>`.
- Only with two courses or more, and only for a course in the tracker's list. Not on the chosen course's own card.
- מערכת שעות has no cards, so the choice is made in another tab. To switch course: back to all, then another card.

**While on:** one strip between the top cards and the tabs, in the course's colour (the `item` class and its colour class):

`בלשוניות מוצג רק: **מבוא לניהול**` [`הצגת כל הקורסים`] `בקורסים האחרים: 5 חדשים · מרתון היום`

```css
.only { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
  margin-block-end: var(--s3); padding: 6px 12px; overflow-wrap: anywhere; }
.course-card .line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; }
```

- The button is `primary`, so it stands out in light and dark. At 1440 and 780 all is on one line when it fits; at 400 the name, the button and the rest wrap under each other.
- **Not sticky.** The tabs and the open card's name already are; a third sticky line would take too much at 400.

### 2. The cards above
No extra words there. The strip is under them and says "בלשוניות", and each top card names its course.

### 3. What is hidden, and late work of others
- **Hidden news:** the strip's quiet text, `5 חדשים` (one: `חדש אחד`), and `מרתון היום` when there is one. With neither, that part is not shown.
- **Late work of other courses:** in מטלות, under the chosen course, a small heading `באיחור בקורסים אחרים`, then those courses as ordinary closed cards with their red pill. Keep the whole card, not only its late rows: otherwise its count would be wrong.
  `.cards > h3 { grid-column: 1 / -1; margin: 0; font-size: var(--fs-m); }`

### 4. Empty tab
- One text for all: `לא נמצאו פריטים של הקורס הזה בלשונית הזו.` It comes first, above late work of others and items without a matched course.
- Only when that course was really checked. Otherwise the existing text: `courseFailed`, `postsNotChecked`, `tasksUnknown`, `tasksPartial`, or the מידע-נט notice.
- While on, the lines "אין מטלות: …", "אין הודעות: …" and the like are not shown.

### 5. Search and calendar file
- **Search stays in all courses,** the chosen one's results first. Typing a word is a new question, and this hides nothing and needs no second search. Quiet line under the field: `החיפוש הוא בכל הקורסים.`
- **Calendar file:** all courses, with `הקובץ כולל את כל הקורסים, גם כשמוצג קורס אחד.` under `calIntro`. Both lines only while on.

### 6. The card that is left
Opens by itself in every tab, at full width; the student has already chosen it. It can be closed. Cards of late work elsewhere and without a matched course stay closed. After `הצגת כל הקורסים` it stays open.

### 7. Focus and screen reader
| What happened | Focus | `role="status"` |
| --- | --- | --- |
| Turned on | the button `הצגת כל הקורסים`, with the strip scrolled into view | `מוצג רק: <course>` |
| Turned off by the button | the course's card in this tab, or the panel if it has none | `מוצגים כל הקורסים` |
| Turned off by a link | as every link to a card | `מוצגים כל הקורסים` |
| A refresh removed the course | stays; if it was in the strip or the removed card, the panel | `הקורס כבר לא ברשימה. מוצגים כל הקורסים.` |

A failed refresh changes nothing. The status element is always in the page, outside the strip.

### The newer parts
- **Exam calendar (`#week/exams`): always all courses.** Its question is how the exams lie beside each other. With one course, "4 שבועות בלי מבחנים" and "6 ימים בלי מבחן" would be false. Quiet line above it while on: `בלוח המבחנים מוצגים כל הקורסים.` The view שיעורים is filtered. This is the one exception to "all tabs", so tell the user.
- **הקלטות:** only its card, opened. Reading goes on for all courses, the chosen one next. "3 מתוך 9 קורסים" still counts all.
- **Own tasks:** those of the course; late ones elsewhere as in point 3. The add form starts with the chosen course. Saving for another course turns the filter off, then focuses the task as usual.
- **Days filter, topics, views:** work inside the course; their numbers count only what is shown. Clearing one doesn't clear the other.

### Corrections to the plan
1. **No `select`:** "leaves the focus on the select" and the look borrowed from the popup's filter are gone. Of its texts only `filterClear` is reused.
2. **Links, one rule:** in the `followed` effect of `App.tsx`, when the address names a course whose card isn't on screen because of the filter, turn it off and look again. This covers exams, own tasks, notifications and calendar tiles. The late link keeps the filter, because its card is there.
   The top lesson card links to `#week` without a course, so its press must turn the filter off itself when the lesson is another course's.
3. **Warnings must survive (must).** While on, `waiting` in `App.tsx` must look at the chosen course only. Otherwise open work elsewhere hides "the list is not up to date", and the tab would wrongly say there is nothing. `unchecked` stays for all courses.
4. **Plumbing:** `only` and its setter can travel in `Look`, which every card already gets. Each tab's `opened` set gets the chosen id when it is turned on.
5. **Order:** add `only` to the `redo` text of `useKeptOrder`, or the chosen course may not come first.
6. `Week` needs the filtered blocks for lessons, but the unfiltered `tests.blocks` for the exam calendar.
7. "Five tabs" is six, and "late rows only" becomes the whole card.

**Stays as planned:** never saved and not in the address; "סימון הכול כנצפה" hidden while on; items without a matched course stay after the chosen one; the check on the real site of how many there are, and stopping if they fill the screen.

**Pictures:** the button in an open card; the strip with a long mixed name and both hidden notes; all six tabs while on; late work elsewhere; an empty tab; a course that didn't load; the exam calendar with its line. Light and dark, 1440, 780 and 400.

**Accepted limits:** switching course takes two steps. As today when changing views, an unfinished score form in a card that gets hidden is lost.

## Tests

- **Unit, `tabs`:** each tab with `only`; counts; `empty`; a block without a course stays; late rows of others without their other lists; `line` the same with and without `only`; days only of shown lessons, also when they are all
  after this week; a course with no lessons; `hidden` counts nothing twice.
- **Pages:** no control with one course or during loading; gone after the course is; the empty texts; topic and date filter together with a course; no "סימון הכול כנצפה"; the calendar file still has all courses;
  search results elsewhere, and the words kept after "all".
- **Browser:** choose, walk through the five tabs, reload: all courses. A top card's exam of another course: filter off, row in sight. The late link: filter on, late rows in sight. An open own task form in a hidden course.
- **Real window, look only:** each real course once through all five tabs. Count the exams and lessons without a matched course: if they fill the screen under every course, stop and bring it back to the plan.
- Pictures for `ux-expert`: five tabs with a course chosen, light and dark, at 1440 and 400 px; late work elsewhere; an empty tab; the search.
