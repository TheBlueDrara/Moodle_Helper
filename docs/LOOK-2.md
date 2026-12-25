# The look, parts 2 and 3 (0.23.0 and 0.24.0)

Ideas 11 to 17 of [UI-IDEAS-2.md](UI-IDEAS-2.md), approved by the user on 2026-12-24. Conditions found by the project manager; the exact values and texts are in [LOOK-VALUES.md](LOOK-VALUES.md).

## 0.23.0

- **14, three cards at the top.** Replaces the thin line. Must stay: it is the only repeat; the late mark is its own link beside the task's link; an hour or a room is never cut; "עוד לא נטען" and
  "מתקיים עכשיו"; all three cards have the same height. Below 62rem as today.
- **13, "all done".** The large card is in מטלות, the top card has one short line. Neither may say it when the homework list failed or is old.
- **17, topic buttons in one scrolling line.** "עזרה ושעות קבלה" is the only place with both lecturer buttons: the chosen button scrolls into view, and one button is visibly cut at the edge.
  The date filter keeps its own line.
- **12, settings.** Keep the question before "ניתוק ומחיקה" and the switched-off state of the reminder list.
- **11, folds.** Own arrow and soft opening, off with reduced motion.
- **16, new icon.** Also check it at 16 px with the number on it.

## 0.24.0: files as cards

- The user found the file list in three columns hard to read. So an opened card takes the whole width (`grid-column: 1 / -1`), one file per line, with column titles.
- Courses with recently added files or a study pack stay full-width blocks, first, because those rows show without opening anything. Only the other courses become cards, three in a row.
- Search still hides the list. `Pack.tsx` still keeps a pressed star in place. Check the `:has()` rules on `.files-list`.
- The closing line that stays in sight (idea 11) became a summary that stays in sight at the top: same job, no extra button. The user is told, and can still ask for the line.
- Details: [LOOK-VALUES.md](LOOK-VALUES.md).
