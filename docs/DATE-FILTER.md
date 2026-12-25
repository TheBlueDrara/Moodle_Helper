# A days filter in every tab (0.25.0)

Asked by the user on 2026-12-25: "add the feature of days filter to every section even for work and grades". הודעות has one since 0.20.0 (`filterByDate` in `lib/tabs.ts`, the `.dates` line in `Posts.tsx`):
all, last 3 / 7 / 14 days, more than a month ago, specific dates. It is reused, not copied.

## Rules that stay

- Never saved: a forgotten filter must not hide anything after a reload.
- What is hidden is counted, with a button that shows everything again.
- Nothing urgent disappears silently: late homework, new items and items without a date are shown or named.

## Decided by `ux-expert`, 2026-12-25

One shared component, the `.dates` line of `Posts.tsx`. One filter per tab, forgotten on reload. Tab numbers, the three cards, "אין מטלות פתוחות" and the calendar file always use all the data.

| Tab | Label | Date | Choices |
| --- | --- | --- | --- |
| מטלות | `מועד הגשה:` | deadline | ahead |
| הודעות | `פורסמו:` | posting day | as today |
| מבחנים קרובים | `מועד המבחן:` | exam day | ahead |
| ציונים | `תאריך המבחן או ההגשה:` | deadline of the work; a test of מידע-נט has none | back, as in הודעות |
| הכול (tests) | `תאריך:` | both of these | both ways |
| חומרי לימוד | `נמצאו לראשונה:` | the day the file was found (`seen`) | back, without "more than a month" |
| מערכת שעות | `שיעורים:` | the lesson's day | ahead, without "more than a month" |

- **Ahead:** `כל המועדים`, `ב-3 הימים הקרובים`, `ב-7 הימים הקרובים`, `ב-14 הימים הקרובים`, `בעוד יותר מחודש`, `בתאריכים מסוימים`.
- **Both ways:** `כל התאריכים`, `עד 3 ימים מהיום`, `עד 7 ימים מהיום`, `עד 14 ימים מהיום`, `יותר מחודש מהיום`, `בתאריכים מסוימים`.
- Ahead and both ways include day N itself, so "בעוד 3 ימים" is inside "3 הימים". Back stays as today.
- Never filter by `Test.appealBy`: it is the last day to appeal, not the test's day. The day a grade was given is not known.

### What stays and what is named

- 3, 7 and 14 days always keep new items, items without a date, late work and tests that can still be appealed (files: see below). Closed late work may be hidden, but it is counted.
- "More than a month" and specific dates are strict.
- One line in all tabs, instead of `datesHidden`: `מחוץ לתאריכים שנבחרו: 4.` and today's `הצגת כל התאריכים`.
- Amber when something important is hidden: `כולל:` and only what is really there, with commas. All tabs: `פריטים חדשים`, `פריטים בלי תאריך`. מטלות: `מטלות באיחור`, `מטלות להגשה בקרוב` (the ◷ ones).
  הודעות: `אירועים קרובים`. מבחנים: `מבחנים קרובים` (3 days), `מבחנים שהשתנו`, `מבחנים שעוד אפשר לערער עליהם`. מערכת שעות: `שיעורים עם הודעה על שינוי`.
- A dated row without a date says `dateUnknown`.
- Empty: `לא נמצאו מטלות בתאריכים האלה.`, and the same with `מבחנים`, `ציונים`, `מבחנים או ציונים`, `קבצים`, `שיעורים`. Notices about old or failed lists stay above it.

### Per tab

- **מטלות:** folds stay, because they are states, with filtered counts.
- **מבחנים וציונים:** the choice stays when the view changes; the words and the direction change. While filtering, no "older" folds.
- **חומרי לימוד:** files without a date are hidden, new ones stay. Quietly in the line: `לרוב הקבצים אין תאריך, כי הם היו כאן לפני התוסף.`; they alone never make it amber. While filtering: no cards, folds or study pack,
  one block per course with its rows, the section in its column, stars and "הסתרה" as usual. The normal list stays mounted but hidden, as during a search. Hidden files only when "הצגת מוסתרים" is ticked.
  A search ignores the filter, and the line is not shown then.
- **מערכת שעות:** `כל השיעורים` is today's view. 3 and 7 days: a short table without "שיעורים נוספים". 14 days and specific dates: the first seven days with a lesson are the columns, the rest stay in the fold.
  Specific dates in the past: `שיעורים שעברו לא מוצגים.`

### Where the line stands

- מטלות, מערכת שעות: its own line above the column titles, below the notices.
- מבחנים: at the end of the row of the view buttons (`margin-inline-start: auto`); below 48rem its own line under them.
- חומרי לימוד: in the line of "עדכון הרשימה", before "הצגת מוסתרים"; at 400 its own line.
- No line when the tab has no items.

Not built: "more than a month" for files (their days are known only since the installation) and for lessons, one filter for all tabs, saving the choice, a filter in the popup.
