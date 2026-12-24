# One course at a time (0.26.0)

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

## `ux-expert` must decide

1. The control: place between cards and tabs, how it looks while on, light and dark, at 1440 and 400 px. Must it stay in sight while scrolling, given the sticky column titles?
2. How it is clear that the cards above it show all courses.
3. The words for the hidden new items and today's event, and for the late rows of other courses in מטלות: do they need a title of their own?
4. One empty text per tab for one course, or one for all.
5. The line in the search, and the line in the calendar file.
6. Files as cards (0.24.0): is the only card open at once, at full width?
7. What a screen reader hears after a choice, and after a link or a refresh turned the filter off.

## Tests

- **Unit, `tabs`:** each tab with `only`; counts; `empty`; a block without a course stays; late rows of others without their other lists; `line` the same with and without `only`; days only of shown lessons, also when they are all
  after this week; a course with no lessons; `hidden` counts nothing twice.
- **Pages:** no control with one course or during loading; gone after the course is; the empty texts; topic and date filter together with a course; no "סימון הכול כנצפה"; the calendar file still has all courses;
  search results elsewhere, and the words kept after "all".
- **Browser:** choose, walk through the five tabs, reload: all courses. A top card's exam of another course: filter off, row in sight. The late link: filter on, late rows in sight. An open own task form in a hidden course.
- **Real window, look only:** each real course once through all five tabs. Count the exams and lessons without a matched course: if they fill the screen under every course, stop and bring it back to the plan.
- Pictures for `ux-expert`: five tabs with a course chosen, light and dark, at 1440 and 400 px; late work elsewhere; an empty tab; the search.
