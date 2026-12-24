# D6: a study pack per course

Decided 2026-12-24. Favourites, notes and study packs are one tool in the tab חומרי לימוד. Guidance by `ux-expert`.

**Left out:** copy link, keyboard shortcuts, "open all" (it can mark items as viewed, start downloads and open many tabs), reordering, tags, a pack across
courses, a pack in the popup, export, a character counter, a star in the search results.

## Layout
```
[h2]  ☆ new file [חדש]        section          type
      ───────────────
      ערכת לימוד                                      h3
      ★ file name             section          [הוספת הערה]
      ★ file name             section          [עריכת ההערה]
        the note, in full
      ▸ כל החומרים (24)
```
- One `Star` button before every file name: new rows, pack rows and the fold. It adds and removes.
- A pack file stays in the fold with a filled star: the fold is the full list by the lecturer's sections. The pack is the student's shortcut.
- New files come first, then the pack. A new file in the pack shows once above the fold, in the pack, still marked "חדש". The limit of 5 and the count of new files on
  the fold cover only new files outside the pack. The count on the tab does not change.
- Pack rows are in the order they were added. Course blocks do not move when something is added.
- A course without a pack looks as before, apart from the stars. Its open fold starts with `packHint`.
- The pack is `div.part.pack` after the `ul` of new files, with `Row`. Third column: `div.acts` with the note button. Note, editor and question go in `under`.
- In the fold, name and type are wrapped in one `span`, the second column.

```css
.star { inline-size: 28px; min-block-size: 28px; padding: 0; border-color: transparent;
        background: transparent; color: var(--muted); font-size: 1.0625rem; line-height: 1; }
.star[aria-pressed='true'] { color: var(--text); }
.starred, .sect li { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 4px; align-items: start; }
.starred > :last-child, .sect li > :last-child { padding-block: 3px; }
.sect li { padding-block: 1px; }
.pack .under { padding-inline-start: 32px; font-size: 0.875rem; }
.pack .note { white-space: pre-wrap; overflow-wrap: anywhere; }
.pack textarea { display: block; inline-size: 100%; min-block-size: 60px; margin-block-start: 4px;
  padding: 5px 8px; border: 1px solid var(--control); border-radius: 6px;
  background: var(--bg); color: var(--text); font: inherit; resize: vertical; }
.body > ul:not(:empty) + .pack, .body > .pack ~ details { border-block-start: 1px solid var(--line); }
```

## Texts
| Key | Hebrew |
|---|---|
| `packTitle` | ערכת לימוד |
| `packHint` | לחיצה על ☆ מוסיפה את הקובץ לערכת הלימוד, שמופיעה בראש הקורס. |
| `packStar` (screen reader) | בערכת הלימוד |
| `packAdd` / `packRemove` (tooltip) | הוספה לערכת הלימוד / הסרה מערכת הלימוד |
| `packRemoved` (status) | הוסר מערכת הלימוד: |
| `packAsk` | להסיר מהערכה? גם ההערה תימחק. |
| `packAskYes` | הסרה ומחיקת ההערה |
| `packGone` | לא נמצא ב-Moodle |
| `packCourseGone` | הקורס לא מופיע ברשימת הקורסים שלך. הערכה נשמרה. |
| `noteAdd` / `noteEdit` | הוספת הערה / עריכת ההערה |
| `noteLabel` | הערה |
| `noteHint` | עד 300 תווים. נשמר במחשב הזה בלבד. |
| `noteSave` | שמירה |
| `noteSaved` (status) | ההערה נשמרה. |

Existing `cancel` and `saveFailed` are reused.

## Behaviour
- **Star:** `aria-pressed`, fixed label `בערכת הלימוד: <file name>`, the icon is `aria-hidden`.
- **Removing:** without a note at once. With a note, or typed text that is not saved, `packAsk` opens under the pack row, also when the star was pressed in the fold.
  Buttons: `packAskYes` (`.danger`) and `cancel`.
- **Note editor:** a `panelbox` form, labelled `textarea`, `rows=2`, `maxlength=300`, `dir="auto"`, and `noteHint`. Saving an empty text deletes the note. Enter makes a new
  line. The note is shown as plain text.
- **Escape** closes the editor only if the text did not change. In the question it cancels.
- **Failed save:** `saveFailed` as an alert. The editor stays open with its text.
- **Two dashboard tabs:** change only this file in the newest saved data, one change at a time (`navigator.locks`). Never replace the text of an open editor.
- **Buttons must not move under the mouse (must).** Adding a file pushes the fold down, so the next click could hit another star. Compare the pressed star's `top`
  before and after, and `scrollBy` the difference. Chrome may already do this itself: the result must be right either way.

| After | Focus goes to |
|---|---|
| Star in the fold | stays |
| Star on a new row | the same file's star in the pack |
| Remove in the pack | the next row's star, else the previous one, else the fold's `summary` |
| Question opens | "ביטול" |
| Question cancelled | the star that was pressed |
| Editor opens | the text field |
| Save or cancel the note | the note button |

One `p.sr[role=status]` for the tab says `packRemoved` with the name, and `noteSaved`.

## Data
- `storage.local.packs`: a list of files for each Moodle address, so a new address never wipes older notes. Per file: module ID, course ID and full course name, file name, section, address, time added, note.
  Only the user's own clicks remove anything.
- Name, section and address on screen come from the list when it has them, else from what was saved. Check a saved address with `safeUrl` before it becomes a link.
- **File gone:** plain name without a link, `pill warn` with `packGone`, note and star kept. Only when the course's list loaded without failing and is newer than the
  time the file was added.
- **Course list failed or not loaded yet:** the saved pack with saved names and links, without that claim.
- **Course with a pack but no files listed:** its block stays, it is not in "אין חומרים", and there is no "כל החומרים (0)".
- **Course not in the student's list any more:** its block goes last, in grey, with `packCourseGone`. Only when the tracker or the file list loaded, never during loading.
- Where rows go is decided in `lib/tabs.ts`, data only. Saving is in its own small module.

## Pictures
Light and dark, 1100 and 400: (1) no pack, fold open with the hint (2) pack of 3: no note, one line, 300 characters, fold open (3) new files and a pack, one new file in
it (4) editor open, and with the save error (5) the remove question (6) file gone, list failed, course gone (7) long English name with a Hebrew note.
