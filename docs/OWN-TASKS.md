# Own tasks (0.29.0)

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

The design below was decided after 0.26.0 and wins over anything above that differs.

## Design by `ux-expert`, 2026-12-25

Read from the plan and code only; no pictures exist yet. Words: Moodle's is always `מטלה`, the student's is always `משימה`.

### 1. The mark
- `✎ משימה שלי`, as `<span class="pill plain">`, with the pencil `aria-hidden`. Not "אישית": a lecturer can use that word too. Move `.pill.plain` from the dashboard's CSS to `base.css`, the popup needs it.
- Where only text works: `משימה שלי:` before the title.

### 2. Adding
- **Place:** above the cards, not in one. A `.viewbar` holds the button `הוספת משימה`, then the days filter. At 400 px each has its own line. The button also shows above "אין מטלות פתוחות".
- **Form:** a `.panelbox` under that line, above the cards, `aria-label` = `הוספת משימה`. Focus goes to the first field. Editing uses the same form in the row's `under`, `aria-label` = `עריכת משימה`.
- **Fields:** `מה צריך לעשות`, `קורס` (empty choice `בחירת קורס`), `תאריך`. Under a chosen date, quiet, the date in Hebrew words, because Chrome shows the field in its own language.
- **Buttons:** `שמירה`, `ביטול`; when editing also `מחיקה` (`danger`) at the far end.

```css
.own-form .fields { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) 10rem; gap: 8px 12px; align-items: start; }
.panelbox.own-form .fields :is(input, select) { inline-size: 100%; min-block-size: 34px; margin-block-start: 4px; }
.own-form .danger { margin-inline-start: auto; }
@media (max-width: 48rem) { .own-form .fields { grid-template-columns: minmax(0, 1fr); } }
```

The select gets the same border, radius and background as the inputs. The button row is `.ask-acts`.

### 3. Late
- **In the card:** `! באיחור` (`pill bad`), nothing about handing in.
- **Popup and side panel:** own late tasks get their own group right after Moodle's late group: `משימות שלי באיחור` (`h2.late`). The other groups (`היום`, `7 הימים הקרובים`, `בהמשך`) are mixed by date.

### 4. The row
| מטלה | מועד | מצב |
| --- | --- | --- |
| ☐ **כותרת** `✎ משימה שלי` | `יום ג׳, 5 בינו׳` | `◷ מחר` and a quiet button `עריכה` |

- **Box:** before the title, native, `title="בוצע"`, `aria-label="בוצע: <title>"`. Moodle rows have no box, so it can't be read as Moodle's status. Layout as `.starred` (28px and the rest). The title isn't a link.
- **Date:** no hour; the year only when it isn't this year. Time left in days (`dayWords`), never `relativeTime`, which would say "בעוד 47 שעות". `◷` pill by `dueSoon`.
- **Column title and filter label:** change to `מועד` and `מועד:` in this tab, since an own task has no "הגשה". At 400 px and for a screen reader: Moodle rows keep `מועד הגשה:`, own rows say `תאריך:`.
- **Just ticked:** stays in place until the tab is left. Box ticked, title muted with a line through it, `בוצעה` instead of the time left.

```css
.own-done .title { color: var(--muted); text-decoration: line-through; }
.own-end { display: flex; flex-wrap: wrap; justify-content: end; align-items: center; gap: 2px 8px; }
```

### Cards
- **Order in a card:** own tasks sit among Moodle's late and open ones, by date. On the same day Moodle's comes first.
- **Done later:** a heading of its own at the end, `משימות שלי שבוצעו (2)`, newest first. Not in "בוצעו או בלי מצב הגשה", which speaks of Moodle. So `Tasks` in `tabs.ts` gets `ownDone: Task[]`.
- **Course with only own tasks:** an ordinary card with its colour. A new card is added last, as `useKeptOrder` does. After saving, the card opens and the focus goes to the task's `עריכה`.
- **Course gone from Moodle:** a card without colour or Moodle link, and inside `הקורס לא מופיע ברשימת הקורסים שלך. המשימה נשמרה.` Only when the course list is loaded.

| Closed card | Text |
| --- | --- |
| Moodle's late | `! 1 באיחור`, as today |
| Own late, beside it | `! משימה שלי באיחור`, or `! 2 משימות שלי באיחור` |
| Next is an own one | `◷ מחר · משימה שלי: כותרת` |
| More open | `ועוד 2 פתוחות`, both kinds |
| Only done ones left | `משימות שלי שבוצעו: 2` |

- **Open card's summary:** `3 מטלות · 2 משימות שלי` (one: `משימה אחת שלי`). A kind with none is left out.
- `lines()` treats a just-ticked task as done.

### Top card and popup
- **Top card:** when an own task is next, the label is `✎ המשימה הבאה שלי`, large `מחר`, then course and title. It opens `#tasks/<course id>` in the same tab. The late number counts both kinds.
- **Popup row:** the mark opens the second line: `✎ משימה שלי · קורס · יום ג׳, 5 בינו׳`. Time left in days; late: `! אתמול`. It opens `dashboard.html#tasks/<course id>`.

### Days filter
- Same rules as homework: late always stays in the short ranges, soon and late are named when hidden, done ones go by their date only.
- `whyLate`: `מטלות או משימות באיחור`. `whySoon`: `מטלות או משימות לתאריך קרוב`. `tasksDatesEmpty`: `לא נמצאו מטלות או משימות בתאריכים האלה.`
- Saved outside the chosen dates: `המשימה נשמרה, אבל היא מחוץ לתאריכים שנבחרו.`, in sight, and the focus goes to `הוספת משימה`.

### 5. Texts
| When | Text |
| --- | --- |
| Same homework in Moodle, quiet, under the title | `ב-Moodle יש מטלה דומה: X. אם זו אותה מטלה, אפשר למחוק את המשימה שלי.` |
| Before deleting (instead of the buttons; focus on `ביטול`) | `למחוק את המשימה? אי אפשר לשחזר אותה.` · `מחיקה` · `ביטול` |
| No title | `צריך לכתוב מה צריך לעשות.` |
| No course | `צריך לבחור קורס.` |
| No date, or half typed | `צריך לבחור תאריך.` |
| Before today | `התאריך כבר עבר. אפשר לבחור מהיום והלאה.` |
| Too far | `אפשר לבחור תאריך עד 31 בדצמבר 2027.` (the year is computed) |
| Added / edited / deleted | `המשימה נשמרה.` / `השינויים נשמרו.` / `המשימה נמחקה.` |
| Ticked / unticked | `סומנה כבוצעה: X` / `חזרה לרשימה: X` |
| Save or tick failed | today's `saveFailed`, `role="alert"`, in the form or under the row |

Each error is under its field, with `aria-invalid` and `aria-describedby`; the focus goes to the first wrong field. Status lines are for the screen reader, except "מחוץ לתאריכים".

### 6. Said once
Quiet, at the bottom of the add form only: `המשימה נשמרת רק בדפדפן הזה. היא לא מופיעה ב-Moodle, וסימון "בוצע" לא משנה שם כלום.`

### 7. Reminder, settings, calendar
- **Reminder:** title `משימה שלי: מחר · יום ג׳, 5 בינו׳`. Message in three lines: title, course, `נרשמה בתוסף, לא ב-Moodle.` A press opens `#tasks/<course id>`.
- **Settings:** `remindersLabel`: `תזכורת לפני מועד הגשה, משימה שלי, מבחן או סוף הזמן לערעור`. Added to the hint: `אם התאריך כבר קרוב כשרושמים משימה, לא תישלח עליה תזכורת.`
- **Calendar file:** `משימה שלי: כותרת · קורס`. Description: `נרשמה בתוסף עוזר Moodle. היא לא מופיעה ב-Moodle.`
- **Calendar screen:** with own ones the heading is `מטלות ומשימות`. `calTasksHint`: `מ-Moodle נכנסות מטלות ל-60 הימים הקרובים.`, only when there are Moodle ones. `calOverdue`: `מה שהמועד שלו עבר לא נכנס לקובץ.` `calNoTasks` beside own ones: `בקובץ לא יהיו מטלות מ-Moodle.`

### Corrections to the plan
1. **Own tasks must not silence a Moodle warning (must).** `waiting` in `App.tsx` drives `done`, `unknown` and `partial`. `done` counts own tasks; `unknown` and `partial` must look at Moodle's tasks only, or one own task hides "הרשימה לא עודכנה". New texts: `לא ניתן לדעת אם יש מטלות ב-Moodle: הרשימה לא עודכנה.` and `לא נמצאו ב-Moodle מטלות פתוחות, אבל לא הכול נבדק.`
2. **Top card (must):** an own task there while the homework list is not `listed` also gets `pill warn` with `lineStale`, or it looks as if Moodle has nothing sooner.
3. `ownItems().url` and `Task.url`: `#tasks/<course id>`, which since 0.26.0 opens the card; not `#tasks`.
4. "The fold" is now a heading (`Part`), and done ones go to `ownDone`, not `other`.
5. `openReminder`: `own` needs its own branch, which finds the course in `ownTasks`; deleted meanwhile: `#tasks`.
6. `late()` is now `lateMark`; it and `timeLeft` must not run on own tasks.
7. `keepOwn` must also reach `lateIn` and `line`, so the top card never points to a ticked task.

**Pictures:** those in the plan, and: the form with all three errors, the question before deleting, a just-ticked row, a closed card with both kinds late, a card with only own tasks, a course gone, a filter that hides the saved one, own tasks while Moodle's list failed.

**Accepted limit:** done tasks are never removed by themselves, so that heading grows; the student can delete them.

## Tests

- **Unit, `ownTasks`:** cleaning and length, two changes at once, another address, `ownItems` without done ones, 23:59 in Israel in summer and winter.
- **Unit, `alerts`:** number and red colour with own tasks, without `cache`, without access; key; a new date announces again, a new title does not; chosen inside the days: none, and with fewer days later: one;
  done: none; `openReminder` for `own`; two `updateAlerts` in a row announce once.
- **Unit, `tabs`:** late, open, done, kept; `line` skips a kept one; course gone; block order; `twin` by day, by title, with a submitted one, and not for another course or another day.
- **Unit, `calendar`:** all day, uid the same after a new date, nothing about Moodle in it, own tasks while Moodle's list failed.
- **Pages:** no "הוגש" or "להגיש" in an own row; the form's errors; focus after save, cancel and delete; the filter of the popup.
- **Browser:** add, reload, edit, tick, untick, delete after the question; the number on the icon and the popup follow without a request to the mock Moodle; a refresh does not remove the task or the typed text.
- **Real window:** one own task beside the real homework, then deleted again. Pictures for `ux-expert`: open, late, done, double, form, popup; light and dark; 1440 and 400 px.
