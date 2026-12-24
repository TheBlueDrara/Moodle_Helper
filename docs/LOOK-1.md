# The look, part 1 (0.22.0)

Ideas 1 to 10, with 9 (a), of [UI-IDEAS-2.md](UI-IDEAS-2.md), approved by the user on 2026-12-24. The exact values are there under "Values".
Pictures of the goal: https://claude.ai/artifact/Ln6MPstdLHjYxQcSrmt6VG (dark, wide). Light mode and narrow windows were never drawn: judge them in the screenshots.
Only looks change here: no data rule, no order and no address changes. New CSS uses only the text sizes and spacings chosen first for idea 18:
`ux-expert` picks the 4 sizes and 7 spacings before the coding starts.

## Steps

**4. Width.** First, because the rest is measured against it: 96rem from 100rem up, with a wider course column there.

**6. Edges.** `components/base.css`: `.group` and `.item` take the edge from `var(--edge, var(--c, var(--control)))`, and so does `.now .dot`. In dark mode only, `--edge` for slots 2, 4, 7, 8.
The values in UI-IDEAS-2 are visible enough (3:1), but bring slots 2 and 7 closer together (OKLab 0.091, today's closest pair is 0.125). Choose others with 3:1 and at least 0.11, and let `ux-expert` see all nine together.
`.pill.warn, .ok, .bad` and the today label get `border: 1px solid currentcolor` with `padding-block: 0`, so the height stays. Popup and side panel share these rules.

**2. One sheet.** `.panel` gets the tab's own `--sheet` (`light-dark()`), rounded at the bottom, at least 60vh high. Closed tabs get their paler tone; the top stripes go. The line under the tabs stays.
- `.colhead` is sticky and has the page's background: it must take `--sheet`, or a dark bar shows while scrolling.
- The course colour is mixed on `--mix`, not on the sheet, so its text contrast stays as measured. Muted text now also stands on the sheets: check AA on all ten.
- The box shown when a tab is empty stands on the sheet. The notices in `App.tsx` between the tabs and the panel would cut the tab from its sheet: one wrapper holds the notices and the panels.

**3. Bold.** Messages: a title is 600 when new (also while "new" is held after "נצפה") or a marathon of today, else 400. Graded assignments: 400. Everything else as today.
By a class set in the code from the `held` set in `Posts.tsx`, not from `isNew` and not by `:has()`: nothing may move after "נצפה". `.row .title` is shared by all tabs, so not there.

**5. Timetable.** The row at 12% dark, 8% light. Each lesson is a tile: radius 6 px, `padding: 6px 10px`, `--c` at 45% on `#1b1c20` or 28% on white, hour 1rem/700, room in full text colour.
`.days` columns `minmax(0, 15rem)`, aligned to the start, also in the title row, so titles and tiles line up. Today's column is marked in the title row and by a light band.
Below 62rem each day is a line, as today; the tile stays. Lessons under "שיעורים נוספים" stay plain lines.

**9 (a). Exams.** A room must still fit when rooms appear. The "no rooms yet" line, the note 3 days before, exams without an hour and file buttons on an exam stay. Date and time left on one line with " · ", the date in bold. It may wrap between the two, never inside one. The middle column gets wider in this view only.

**10. Grade bar.** Only when `max` is a number above 0 and the grade is a number from 0 to `max`; then the number is 1.125rem, and under it a bar of 72 by 4 px in the text's colour on `--line`.
- `aria-hidden`: the number says it already. No red or green. Fills from the right, as the page reads. Forced colours: a border.
- A grade above `max` (bonus), a text, a grade without `max` (מידע-נט) and our own calculated score: no bar.

**1. Reactions.** Hover on closed tabs (from the closed tone of idea 2 towards `--t`, or it can't be seen) and on rows with a link, `translateY(1px)` while a button is pressed, and a soft opening of a panel (opacity and 4 px, 120 to 160 ms) only when the tab changes,
never on a refresh or a filter. All off with `prefers-reduced-motion`. Hover only under `@media (hover: hover)`. An `aria-disabled` button does not react.

**7. Feedback.** While refreshing: a small ring inside the button, whose width stays. After: "✓ עודכן עכשיו" where the time stands, for 3 seconds. After "סימון הכול כנצפה": "✓ סומן כנצפה".
0.19.0 already announces the end of a refresh with `updateDone` in `Header`: show and announce one text, not two. "סימון הכול כנצפה" still turns into undo. After a failure only the notice.

**8. Popup.** `.dashboard-link` is sticky at the bottom (8 px), above the list, with a background behind it so nothing shows through. Focus on the last row must not hide under it (`scroll-padding`).
`Report.tsx` is shared with the side panel: check it there too.

## Checks

- Unit: the bold class, the bar's rule (0, `max`, above, text, no `max`), one line per exam, the feedback texts.
- Browser: titles line up with tiles; no sideways scroll at 1440, 1000, 700 and 400 px; the popup's button in sight at 600 px high; the refresh button's width does not change.
- Contrast calculated for text and muted text on all sheets, tiles and rows, light and dark: 4.5 at least, edges 3.
- Pictures for `ux-expert`: five tabs, light and dark, at 1440 and 400 px, plus the popup, late and urgent work, a lesson happening now, and logged out.
