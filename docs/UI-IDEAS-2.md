# Second design review: ideas with more style (2026-12-24)

User's request: "go over all the project and give me more suggestions to improve the UI with style". Three `ux-expert` agents looked at 27 pictures with real data (0.17.1):
**S** style (skill `frontend-design`), **D** design system (`ui-ux-pro-max`), **I** interaction (`web-design-guidelines`). Joined by the main session. **The user approved all of them on 2026-12-24;** idea 9 as (a).

| # | Idea | Who | Size |
|---|---|---|---|
| 1 | **The page answers your hand:** hover on tabs and rows, a small press on buttons, a soft tab change (120 to 160 ms, off with reduced motion) | I | Small |
| 2 | **One sheet under the tab:** the open tab and its content are one surface in the tab's own tone, like a divider in a binder; closed tabs get their tone too | S | Small to medium |
| 3 | **Bold only for what matters:** message titles in normal weight, new and today's in bold; the same for graded work | D | Small |
| 4 | **Use the wide screen:** 96rem instead of 80rem from 100rem up, a wider course column | D | Small |
| 5 | **A timetable that looks like one:** each lesson is a tile in the course colour, a paler row behind it, days closer to the course name, today's column marked | S + D | Small |
| 6 | **Clearer marks in dark mode:** four course edges are too weak (slots 2, 4, 7, 8), and labels like "היום" melt into the block: an outline in the text's colour | D | Small |
| 7 | **"רענון" and "נצפה" that you can see:** a small ring while loading, "✓ עודכן עכשיו", "✓ סומן כנצפה", buttons that don't jump | I | Small |
| 8 | **Popup: the main button always in sight.** The popup is 778 px high and Chrome shows 600 | I | Small |
| 9 | **Exams, one of two:** (a) one line per exam, "יום ג׳, 5 בינו׳ 16:00 · בעוד 12 ימים"; (b) a small calendar leaf with the day and month | D / S | Small / medium |
| 10 | **Grades with a quiet bar** under the number, no red or green, none for a calculated score | S | Small |
| 11 | **Folds:** an own arrow, a soft opening, and in the files tab a line that stays in sight, to close from anywhere | I | Medium |
| 12 | **Settings:** what people change comes first, "✓ נשמר" after each change, the connected address in one line | I | Medium |
| 13 | **A real "all done" card** when there is no homework, honest when the data is old | I | Small |
| 14 | **BOLD: three cards instead of the thin top line:** task, lesson, exam, the time large, the title not cut. Changes the user's earlier choice of one thin line | S | Medium |
| 15 | **BOLD: files as a shelf of cards,** three in a row, instead of nine long bars. Opening one moves its neighbours | S | Medium |
| 16 | **One mark:** a new icon in the binder's colours, also beside the name | S | Small |
| 17 | **Narrow window:** the topic buttons in one line that scrolls | I | Small |
| 18 | **One scale** of 4 text sizes (now 9) and 7 spacings (now 20). Last, because everything must be looked at again | D | Medium |

**Values** (from the reviews; contrast calculated, nothing tried in a browser):

- 1: tab hover `color-mix(in oklab, var(--t) 20%, var(--surface))`; row hover `light-dark(#ffffff80, #00000030)`; press `translateY(1px)`; panel from opacity 0 and 4 px lower.
- 2: `.panel` padding `4px 16px 20px`, radius `0 0 12px 12px`, about 60vh high at least. Sheet dark / light, closed tab dark / light: מטלות `#252627 #faf8f5 #3f3f3e #f6f2ed`,
  הודעות `#242424 #f7f3ea #3d3a35 #f1e9da`, מבחנים וציונים `#232222 #f3ece4 #3a3530 #eadecf`, חומרי לימוד `#242021 #f5e8e1 #3b312e #eed7ca`, מערכת שעות `#211f1f #ece5db #332e29 #ddd1c0`. No top stripes.
- 5: row tint 12% dark / 8% light; tile radius 6 px, padding `6px 10px`, the course colour at 45% on `#1b1c20` or 28% on white; hour 1rem/700; `.days` `minmax(0, 15rem)`, aligned to the start.
- 6: a new `--edge`, only for the edge and the square. Dark: slot 2 `#4a6ae6`, 4 `#a848bf`, 7 `#8b68ee`, 8 `#7f7aa3`. `.pill.warn, .ok, .bad`: `border: 1px solid currentcolor; padding-block: 0`.
- 8: `.dashboard-link` sticky, `inset-block-end: 8px`.
- 14: cards about 68 px high, gap 10 px, the time 1.25rem/700, the title may take two lines; below 62rem as today.

## Real problems found on the way (fix without a design choice)

- "ניתוק ומחיקה" in the settings deletes at once: ask first.
- A typed note in the study pack that was not saved is lost when the page closes.
- "רענון" and the search button lose the keyboard focus while loading (`disabled` instead of `aria-disabled`), and the end of a refresh is not announced.
- `light-dark()` needs Chrome 123, but the manifest allows 116.

**Not looked at by anyone:** late or urgent work, errors, logged out, a lesson happening now, a filled study pack, dark mode at 400 px.
