# Exact values for the new look

From `ux-expert`, 2026-12-24, for [LOOK-1.md](LOOK-1.md) (0.22.0), [LOOK-2.md](LOOK-2.md) (0.23.0, 0.24.0) and idea 18 (0.31.0). Contrast and colour distances are calculated by a script; nothing was tried in a browser.
These values win over the ones in [UI-IDEAS-2.md](UI-IDEAS-2.md).

## Scale: new CSS uses only this, from 0.22.0

| Size | Value | From today (changed in 0.31.0) |
|---|---|---|
| `--fs-s` | 0.8125rem | 0.6875, 0.75, 0.8125; second column of a row (0.875) |
| `--fs-m` | 0.9375rem | other 0.875, 0.9375, 1 (tabs, course names) |
| `--fs-l` | 1.125rem | 1.0625 (star), 1.125; settings h2 (after the review, 0.33.0) |
| `--fs-xl` | 1.375rem | 1.375; the time in the top cards |

Spacings `--s1` to `--s7`: 2, 4, 8, 12, 16, 24, 32 px. Today's 1, 2 become 2; 3 to 5 become 4; 6 to 10 become 8; 11, 12 become 12; 14 to 18 become 16; 20, 24 become 24; 28, 32 become 32.
Sizes, borders, radii and sticky offsets are not spacings and stay. In 0.31.0 change `.colhead` and `.name` together, and check the tab count at 400 px.

## 0.22.0

- `.panel` padding `4px 16px 24px`, below 48rem `4px 8px 16px`. Lesson tile padding 8 px, its hour `--fs-m`/700.
- Edges in dark mode: slot 2 `#4d71c1`, 4 `#9d56ad`, 7 `#865dfb`, 8 `#897c99`. At least 3.06 on the block and 3.15 on the sheet; the closest two of all nine are 0.111 apart (2 and 6).
- No muted text in a tile: `.slot .lesson .muted { color: var(--text); }`. In dark mode it fails on slots 3, 9 and 6. Everything else passes, closed tabs included.
- In light mode the edges of slots 1, 3, 6 and 9 are below 3, as today; the course name says it in words. The "edges 3" check is for dark mode.
- **Light tabs, after the review (2026-12-24):** open `--t` tasks `#c2b8a8`, posts `#d6bd8c`, the others as in dark. Closed: tasks `#f3efe9`, posts `#f4ecdc`, tests `#f3e8db`, files `#f5e4da`, week `#ede3d4`, each with a 1 px outline in `--line`.
  Open against the nearest closed tab: at least 1.44 (1.00 before). Dark values stay.
- Tab hover: `color-mix(in oklab, var(--t) 20%, <closed tone>)`.

## 0.23.0

**14, three cards.** `.now`: `repeat(3, minmax(0, 1fr))`, gap 12 px, equal height; a missing card leaves its place empty. Card: `var(--surface)`, radius 6 px, padding `8px 12px`, the course edge of 7 px instead of the square.
**After the review (2026-12-25), these win:** one column only below 48rem, tighter there (gap 4 px, padding `4px 12px`, time `--fs-l`). The label says "הבאה" when there is a time. From three days ahead the large text is only the days, and the date with the hour is in line 2.
No "אין מטלות פתוחות" while some course was not checked: `ייתכן שחסר מידע`.
Line 1, may wrap, gap `4px 8px`: quiet label, time (`--fs-xl`/700, line height 1.2, `nowrap`), marks. Line 2: course · title, two lines at most; only the task is cut, lesson and exam wrap freely, a room is `inline-block`.
The main link covers the card with `::after`; the late mark and the message link are links of their own above it (`position: relative; z-index: 1`), never nested.

| State (`--fs-m`/600) | Text |
|---|---|
| Late | `! 1 באיחור`, to `#tasks` |
| Late, nothing next | `אין מועד הגשה נוסף` |
| No homework, the list is good | `אין מטלות פתוחות` |
| List failed or old, nothing saved | `הרשימה לא עודכנה` |
| Lesson running | `מתקיים עכשיו` in place of the time |
| Never loaded | `עוד לא נטען` |
| Read, nothing ahead | `אין שיעור קרוב` / `אין מבחן קרוב` |
| The saved ones are over | `השיעורים שנשמרו עברו` / `המבחנים שנשמרו עברו` |
| No מידע-נט | The Zoom card if there is one; no exam card and no invitation |
| Exam changed / message on a lesson | The label of [CHANGES.md](CHANGES.md) as a span / `יש הודעה`, a link |

**13, all done.** Only when the list is good and no course has late, open or failed work; folds of submitted work stay below. `.box`, centred, padding 24 px: `✓` (`--fs-xl`, `--ok`), `אין מטלות פתוחות` (`--fs-l`/600),
quiet `מטלה חדשה תופיע כאן אחרי שתפורסם ב-Moodle.`, then today's link to the grades. Never "הכול הוגש": closed work may not have been submitted. List failed or old: a plain box, `לא ניתן לדעת אם יש מטלות: הרשימה לא עודכנה.`

**12, settings.** Order: תזכורות והתראות, חיבור ל-Moodle, מידע-נט; Moodle first while it is not connected. Connected: one line `✓ מחובר ל-` and the address, and a quiet `שינוי הכתובת` that opens today's form. With an error or without access the form is open.
`✓ נשמר` beside the changed control for 3 seconds, `--ok`, in a `role="status"` that is always there, only after the save worked. Otherwise `saveFailed`, which stays.

**17, topics below 48rem.**

```css
.topics {
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: thin;
  padding: 8px 8px 8px 32px; /* always RTL: the end is on the left */
  mask-image: linear-gradient(to left, #000 calc(100% - 32px), transparent);
}
.topics .chip { flex: none; }
```

The chosen button comes into view with `nav.scrollBy`, not `scrollIntoView`, which can move the page.

**11, folds.**

```css
summary { list-style: none; }
summary::before {
  content: '';
  display: inline-block;
  inline-size: 7px;
  block-size: 7px;
  margin-inline: 4px 8px;
  border: solid currentcolor;
  border-width: 0 0 2px 2px;
  rotate: 45deg; /* points left */
}
details[open] > summary::before { rotate: -45deg; }
@media (prefers-reduced-motion: no-preference) {
  summary::before { transition: rotate 150ms; }
  details::details-content { opacity: 0; transition: opacity 150ms; }
  details[open]::details-content { opacity: 1; }
}
```

An older Chrome opens without the fade, which is fine.

**16, icon.** A folder with one tab and a check, on a 16-unit grid. Background: full square, radius 3, `#23262d`. Tab: x 8 to 13, y 3 to 6, `#d09a78`. Sheet: x 2 to 14, y 6 to 14, radius 1, `#dcc7a0`.
Check: `#23262d`, 2 thick, round ends, (5, 10) to (7, 12) to (11, 8). Beside the name: 20 px, `alt=""`.

## 0.24.0

Decided by `ux-expert` on 2026-12-25, checked against the code by the main session.

**Which courses are cards.** A course with recent files, a study pack, or no longer in Moodle (`courseGone`) is a full-width block. The others are cards. This and the order are fixed when the tab
is opened and its data is there, until the tab is left. A course that appears later is added at the end.

**Closed card.** The whole card is the `<summary>`: arrow, the course name (16px, 600, wraps, never cut), under it quietly `9 חומרים` (one: `חומר אחד`) and `2 חדשים`. No link in the summary:
"פתיחת הקורס ב-Moodle" is the first line inside. Every file hidden: the same card without an arrow, not openable, with `filesAllHidden`.
Three in a row; two up to 62rem; one up to 48rem. A single card stays a third wide.

**Open card.** The whole width. The hole in the row it left is accepted: no `dense`, no reordering. Above 48rem the content starts at `calc(var(--name) + 16px)`, in line with the blocks above.

**Titles.** One `ColHead` above everything. `<h2>` `שאר הקורסים` between the two parts, only when both exist.

**Sticky summary instead of the closing line (changes idea 11).** The open summary stays in sight under the column titles, in cards and in blocks. It shows the course and closes from anywhere, so there
is no second button and no 10-file rule. Opening or closing keeps the summary at the same height on the screen.

## Must be in the pictures

`::details-content` on Chrome 123, the three cards at 62rem with late work and long names, and the icon at 16 px with the number on it.
