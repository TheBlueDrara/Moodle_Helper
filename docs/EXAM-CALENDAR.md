# Exam dates in the calendar (0.27.0)

Asked by the user on 2026-12-25: "add to the plan to build a tab for test dates in the calendar to see which tests are when".

## What is meant

A second view in מערכת שעות, beside the week of lessons: a calendar with every exam on its day, so that the user sees at a glance which exam is when and how much time lies between two of them.

## What exists

- `exams` in `storage.local`, read from "תוכנית בחינות והגשות" in מידע-נט: course, type, sitting, day, hour, room, and `was` when something changed. No new permission and no new reading is needed.
- מבחנים וציונים already lists the exams (`#tests/exams`), with the button that loads the dates and the marks for changes.
- The days filter (0.25.0) comes first; this view should use the same line.

## Rules that stay

- Nothing repeated (user): the list in מבחנים וציונים stays the place for details and files; the calendar only shows the days and links there.
- Every course has its colour. The late sitting (מועד ב) must look different from the first one.
- Dates that are old or could not be read say so. Every saved exam has a day.

## Design by `ux-expert`, 2026-12-25

One continuous calendar of weeks, not separate months: the exam period crosses a month end, so month grids would repeat a week. The details stay in מבחנים וציונים; the calendar shows only which exam is when.

### Two views

- Chips at the top, as in מבחנים (`.viewbar`: chips, then the date line): `שיעורים` (`#week`, opens first) and `מבחנים 13` (`#week/exams`); the number follows the days filter. `aria-label` of the nav: `תצוגת מערכת השעות`.
- Notices about lessons only in שיעורים, those about exams only in מבחנים.

### The calendar

- From the week of today to the week of the last exam. Sunday first, right to left, seven equal columns. Sticky titles `א׳ ב׳ ג׳ ד׳ ה׳ ו׳ שבת`.
- Day number `5`; the first cell and every 1st also have the month, bold: `1 בפבר׳`. Today: a black pill `היום`. Days already over: a quiet number.
- Weeks without exams stay as low rows, they are the time to study. Three or more in a row are one line: `4 שבועות בלי מבחנים`.
- Up to 48rem the same elements are a list: days without an exam disappear, every exam day has its full date. No month arrows.
- One markup: `<ol class="cal">`, one `<li>` per day; days without an exam are `empty` and `aria-hidden`.

```css
.cal, .cal-head { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.cal-head { position: sticky; inset-block-start: calc(3.5rem + 9px); z-index: 1; padding-block: 6px;
  background: var(--sheet); color: var(--muted); font-size: var(--fs-s); font-weight: 600; text-align: center; }
.cal > li { min-block-size: 2.5rem; padding: 4px; border-radius: 6px; background: var(--hover); }
.cal > .weeks-off { grid-column: 1 / -1; min-block-size: 0; color: var(--muted); text-align: center; }
.cal .date { font-size: var(--fs-s); color: var(--muted); }
.cal .date.first { color: var(--text); font-weight: 700; }
.cal .long { display: none; } /* .free is for the screen reader only (.sr) on wide screens */

.exam { display: block; margin-block-start: 4px; padding: 6px 8px; border: 2px solid transparent; border-radius: 6px;
  background: color-mix(in oklab, var(--c, var(--control)) 28%, var(--mix)); color: var(--text); text-decoration: none; }
.exam.late { border: 2px dashed var(--edge, var(--c, var(--control))); background: var(--surface); }
.exam b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  font-size: var(--fs-s); overflow-wrap: anywhere; }
.exam .when { font-size: var(--fs-s); }
.exam:hover b { text-decoration: underline; }

@media (max-width: 48rem) {
  .cal-head, .cal > .empty, .cal > .weeks-off, .cal .short { display: none; }
  .cal { display: block; }
  .cal > li { margin-block-start: 6px; padding: 8px; }
  .cal .long, .cal .free { display: block; }
  .exam b { -webkit-line-clamp: none; font-size: var(--fs-m); }
}
```

### One exam

The whole tile is one link in the course colour: the course name (bold, two lines at most, all of it on a phone); `מועד א׳ · 16:00`, without an hour `מועד א׳ · עוד אין שעה`; the exam type only when the course has more than one type ahead;
at most one mark: the change (`examMark`), otherwise within 3 days `◷ מחר`.

- מועד ב, and any sitting other than א, 'A' or 1: a dashed frame, no fill, and the words. An empty sitting is a normal tile without the word מועד.
- Two on one day: one under the other, earliest first, without an hour last. Unknown course: grey, with the name from מידע-נט. No room here: it is on the course's card.

### Between exams

In the phone list a quiet line before the next exam day: `6 ימים בלי מבחן` (one: `יום אחד בלי מבחן`; none: no line), the full days between two exam days. Inside the later day's `<li>` (`.free`). No advice.

### A press

Goes to `#tests/exams/<course id>`, which opens that card; without a known course `#tests/exams`. Browser Back returns to `#week/exams`.

### No homework and no lessons in it

The question is which exam is when; lessons would fill every day and deadlines have their own tab.

### States (texts and rules of מבחנים)

| State | Shown |
| --- | --- |
| Date, hour or room changed | the `examMark` label as an amber pill; the old date is on the card |
| Old, unreadable or all past | the same amber notices as in מבחנים, above the calendar |
| Not loaded | box: `מועדי המבחנים עוד לא נטענו.` |
| Loaded, none ahead | `לא נמצאו מבחנים קרובים.` and no empty grid |
| מידע-נט not connected | `ConnectBox` with `testsConnectHint` |

- Not loaded, old, unreadable or past: a link to `#tests/exams`, `לטעינת המועדים`. The load button is not built twice. Unreadable or old exams that are still ahead stay under the notice.
- Hide the general alert about unreadable exams in this view too. Foot: `testsReadAt` with the exams' own time.

### Filter and file

- The days filter: `מועד המבחן:`, `ahead`, with the month, its own state apart from the lessons, with the exam part of `datedRow`. Empty: `לא נמצאו מבחנים בתאריכים האלה.` While filtering, the calendar runs from the first shown exam's week to the last one's.
- The calendar file stays under both views, unchanged.

### Keyboard and screen reader

A list, not a table. Tab goes from exam to exam by date. `.cal-head`, empty days and the weeks line are `aria-hidden`. Each link's `aria-label`: `course, type, מועד א׳, יום ג׳, 5 בינו׳ 16:00, בעוד 11 ימים`, and the change.

### Pictures

Real course colours, dark and light: 13 dates at 1440, 780 and 400; two on one day, a long mixed name, an unknown course; today, tomorrow, a changed date, a Friday; four weeks without exams; a single exam; the states; a 14-day filter and specific dates;
שיעורים with the chips at 1440 and 400; the card after a press. Look first at 780, where a column is about 95 px.
