# Own tasks (0.25.0)

Feature 3 in [BACKLOG.md](BACKLOG.md), approved by the user on 2026-12-24: a title, a course and a date, in the same list, reminder and icon number as homework.
No new permission and no request to any site. Built after 0.24.0, so the look is already the new one; names below are from 0.19.0.

## Rules

- **Never looks like Moodle's.** Every own task carries a mark that says the student wrote it, on every screen, in the reminder and in the calendar file. No text about it says
  "הוגש", "לא הוגש", "אפשר להגיש" or "לפי Moodle". Marking it as done changes nothing in Moodle, and the text never suggests that it does.
- **Three fields, all required:** title, course (from the student's Moodle courses) and date. No hour: it counts until the end of that day in Israel, and no screen shows an hour for it.
- **Written only in מטלות** on the dashboard. The popup and side panel show it and lead there: a popup closes on the first click outside and would lose the text.
- **Open until the student says so.** After the date it is late, on top and in the red icon number, until it is marked as done, moved or deleted. Nothing is ever deleted or marked by itself.

## Data

`storage.local`, key `ownTasks`: `Record<baseUrl, OwnTask[]>`, by Moodle address like `packs`.

```ts
interface OwnTask {
  id: number; // Date.now() when it was made; far above Moodle's event IDs
  title: string; // plain text, 1 to 200 characters
  course: { id: number; name: string }; // Moodle's full name, as in PackFile
  at: number; // 23:59 in Israel on the chosen day, ms
  dated: number; // when `at` last got a new value, ms; saving the same date again keeps it
  done?: number; // when it was marked as done, ms
}
```

- **Title:** direction characters, control characters and line breaks become a space, then trim, as `clean` in `lib/calendar.ts` does: export that one. Empty after that: not saved.
- **Date:** `israelTime(y, m, d, 23, 59)`. From today to 31 December of next year (`min` and `max` on the field, read through `validity`). An edit that does not touch the date is allowed when that date has passed.
- **No limit on the number**, and done ones are kept: removing them would be deleting the user's data.
- **Course gone from Moodle:** the task stays, with its saved name (`shortCourseName`) and no colour if none is saved. The edit form still offers that course.
- **Other Moodle address:** those tasks are not shown and not counted, and come back with the address.
- **No access to Moodle:** no number and no reminder, as with homework: the screens show only the notice then. Logged out changes nothing.
- "ניתוק ומחיקה" of מידע-נט does not touch them. Removing the extension deletes them; the README line about notes must name them too.

## Code

**`lib/ownTasks.ts`, new**

- `readOwn(baseUrl)` and `changeOwn(baseUrl, id, change)`. Move the shared body of `changePack` (lock, newest saved list, replace, append or remove by `id`) into one helper that both use;
  cutting the note stays in `changePack`. The lock name is the storage key, so two dashboard tabs don't overwrite each other.
- `ownItems(tasks): Item[]`: the ones not done, as `kind: 'homework'`, `durationMs: 0`, `actionable: true`, `own: true`, `url` = `dashboard.html#tasks` in the extension.

**`lib/moodle/items.ts`:** only `own?: true` on `Item`. `groupHomework` and `badgeFor` stay as they are. Own tasks are never written into `cache`, which each refresh replaces.

**`lib/alerts.ts`**

- `homework()`: with an address and access, `[...(cache?.items ?? []), ...ownItems(own)]`, also when `cache` is missing. The number and its colour follow from that.
- Key of an own task: `own:<at>:<id>`. The second part is the deadline, as `sendReminders` needs, so a new date is announced again and a new title is not. Homework keeps `<id>:<at>`:
  changing it would announce everything once more.
- Same switch and same number of days. **No reminder when the date was already that close when it was chosen** (`at - dated <= days`): the student has just typed it. The number and the list still show it.
- The message: title, course, and the own mark in place of the hour.
- `openReminder`: `own` opens `#tasks`. Its regex and the filter after it (`exam` gives `exams`) must not produce `#tests/own`.

**`entrypoints/background.ts`**

- A change of `ownTasks` runs `updateAlerts()` only, never a refresh of Moodle.
- That can now overlap the one after a refresh, and both write `reminded`. All calls go through one queue, or a reminder comes twice. Not the queue of the tracker, which can take long.

**`lib/tabs.ts`**

- `Input.own?: OwnTask[]` and `Input.keepOwn?: ReadonlySet<number>`. `Task` gets `own?: OwnTask` and `twin?: string`. Own tasks never go in `items`, neither here nor in `Next.tsx`.
- Key `own-<id>`, `isNew: false`, `url: '#tasks'`, block by `byId.get(course.id)` or the saved course with its short name.
- Not done and the date passed: `late`, without `accepted`. Not done otherwise: `open`. Done: `other`, the fold "בוצעו או בלי מצב הגשה". No new fold.
- Done but in `keepOwn`: stays in `late` or `open`, where it would be without `done`, so that no row and no course moves under the mouse. `line.task` and `line.late` skip it.
- `twin`: see "The same homework in Moodle".

**`entrypoints/dashboard/App.tsx`:** `readSaved` reads the tasks too; `useYedion` already reads again after every change. It holds `keepOwn`: the tasks marked as done since the tab מטלות was opened,
emptied when the tab is left, as `kept` in `Files.tsx`. In the top card an own task has the mark, and its link opens in the same tab, not a new one.

**`entrypoints/dashboard/Tasks.tsx`**

- One button to add, one form at a time. The state of the form is in `Tasks`, not in the row, so a refresh or another tab keeps the typed text.
- An own row: a native checkbox for "done", the title as text (no link), the mark, the date without an hour, the time left, and one button to edit.
  `late()` must not run on it: both of its texts speak of handing in.
- The edit form opens in the row's `under`, with save, cancel and delete. Delete asks first, as `Pack.tsx` does. A row has no delete button of its own.

**`lib/calendar.ts`, `Calendar.tsx`**

- Own tasks are a separate source, in the same list "מטלות" as the homework, by date. `Calendar` keeps getting Moodle's `items` alone: its notices about a failed list depend on that.
- `uid: own-<id>@moodle-helper` (never the date, so a moved one keeps it), `allDay: true`, the mark as the label, course after the title. The description says that the student wrote it: no "לפי Moodle", no link.
- Not done and not late only, as homework. "אין מטלות" is not said when there are own ones. The line about 60 days is about Moodle's homework only.

**Popup and side panel, `Report.tsx`:** lists `[...cache.items, ...ownItems(own)]`, also with no `cache`, if there are own ones. The course filter then counts and hides them like homework.
The row has the mark and no hour. `Next` keeps getting `cache.items`. The side panel follows changes, because `useYedion` listens to the storage.

## The same homework in Moodle

The usual case: the lecturer says it in class, the student writes it down, a week later it is in Moodle.

- Never merged, hidden or marked as done by itself: titles differ, and a wrong guess would hide real work. Until the student acts, both are listed, counted and announced.
- `twin` is the title of a Moodle task in the same course's block with the same Israel day, or the same title after `normalize`. Any group counts, submitted too: then the own one is probably done.
  One quiet line under the own row says that Moodle has this one, and the student ticks or deletes their own. Not on a done one.

## Edge cases

- The second click of a double click is ignored on save and delete.
- While a form is open, "add" and the edit buttons of other rows move the focus to it. Leaving the page with changed text warns, as notes do. Escape closes only an unchanged form.
- A failed save: the form stays open with its text and says so. A failed tick: the box goes back and the tab says so.
- Deleted in another tab meanwhile: saving the form brings it back, ticking does nothing.
- Back from done (the box in the fold): it returns to its place, and the focus stays on its box.
- After saving the focus goes to the task's edit button, after deleting to the add button, after cancel to the button that opened the form. Each result is said in one `role="status"`.
- No course list yet, or no courses: no add button. The tasks that exist are still shown.
- "אין מטלות פתוחות", also in the "all done" card of 0.23.0, is not said while an own task is open.

## Left out

An hour, a task without a course, a link or a note, repeating tasks, adding from the popup, finding them in the search (it searches Moodle's files), closing the line about a double, copying to another computer.

## `ux-expert` must decide

1. The mark: word and look, the same everywhere. Also as the label in the calendar file and in the reminder, where only text works.
2. Add button and form: texts, place, and at 400 px. The name of an empty course choice.
3. The late state. "באיחור, עדיין אפשר להגיש" is wrong for an own task, also as the title of the popup's first group: another title, or own late tasks apart?
4. The row: where the box is, what a done one looks like until the tab is left, and that the box is clearly not Moodle's status.
5. The line about the same homework in Moodle, the question before deleting, the errors (no title, no course, date before today or too far), and every status text.
6. Where it says, once, that these tasks are only in this browser and that Moodle does not know them.
7. The reminder's title and message (its title now begins with "מועד הגשה"), and the settings text about reminders.

## Tests

- **Unit, `ownTasks`:** cleaning and length, two changes at once, another address, `ownItems` without done ones, 23:59 in Israel in summer and winter.
- **Unit, `alerts`:** number and red colour with own tasks, without `cache`, without access; key; a new date announces again, a new title does not; chosen inside the days: none, and with fewer days later: one;
  done: none; `openReminder` for `own`; two `updateAlerts` in a row announce once.
- **Unit, `tabs`:** late, open, done, kept; `line` skips a kept one; course gone; block order; `twin` by day, by title, with a submitted one, and not for another course or another day.
- **Unit, `calendar`:** all day, uid the same after a new date, nothing about Moodle in it, own tasks while Moodle's list failed.
- **Pages:** no "הוגש" or "להגיש" in an own row; the form's errors; focus after save, cancel and delete; the filter of the popup.
- **Browser:** add, reload, edit, tick, untick, delete after the question; the number on the icon and the popup follow without a request to the mock Moodle; a refresh does not remove the task or the typed text.
- **Real window:** one own task beside the real homework, then deleted again. Pictures for `ux-expert`: open, late, done, double, form, popup; light and dark; 1440 and 400 px.
