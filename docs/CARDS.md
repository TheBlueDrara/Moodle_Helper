# Courses as cards in the other tabs (0.26.0)

The user on 2026-12-25, about the files tab of 0.24.0: "I liked the style that the class tabs are not a list of long classes but like a table of bubbles that I can press one and it opens the content of that class". Then: "do the same for the rest".

## What is meant

מטלות, הודעות and מבחנים וציונים show the courses as cards in a grid. A press opens one: it takes the full width, one item per line. The parts of 0.24.0 are reused (`Summary`, `.cards`, the order that stays while the tab is open).

## Rules that stay

- Nothing urgent may hide in a closed card: late homework, the next deadline, new messages and new grades show on it.
- Nothing repeated, one colour per course, nothing moves while the tab is open.
- The days filter (0.25.0) comes first and must work with the cards.

## Decided by `ux-expert`, 2026-12-25

In מטלות, הודעות, מבחנים וציונים and חומרי לימוד every course is a card. The card already answers the question, a press shows the items. מערכת שעות stays a table.

### All cards

- **Closed:** the name, then at most three lines. Three in a row, two up to 62rem, one up to 48rem.
- **Open:** the summary keeps only the name and the count. "פתיחת הקורס ב-Moodle" is the first line inside. One item per line, small headings, no folds inside a card.
- **Column titles:** `display: none` until a card is open.
- The sticky rule matches `.cards > [open] > summary` in all four tabs.

```css
.cards summary { align-content: start; min-block-size: 5.5rem; row-gap: var(--s1); }
.card-next { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; font-size: var(--fs-m); }
[open] > summary .card-next { display: none; }
```

### מטלות

1. `! 2 באיחור` (red pill, as in the top card)
2. `◷ בעוד 47 שעות · מטלה 8: שם המטלה` (the pill only when soon, otherwise plain)
3. Quiet: `ועוד 2 פתוחות` (one: `ועוד אחת פתוחה`), and the "חדש" mark

Only the lines that apply. Nothing late or open: today's labels with a number, such as `הוגשו ומחכות לציון: 1`. Course not loaded: `לא נטען` on the card, always. Inside: late, open, then headings instead of folds.
Order: late first, then nearest deadline, not loaded, the rest.

### הודעות

- Card: `6 הודעות` (one: `הודעה אחת`) and `2 חדשים`, then the newest title, a new one first: `24 בדצמ׳ · שינוי מועד השיעור`. A marathon today or ahead: `◷ מרתון: מחר`.
- Topics and days filter: only courses with a match, and the count is of the matches. Open cards stay open.
- "עזרה ושעות קבלה": every course has a card, and both lecturer buttons are always visible at its bottom, outside the summary (no buttons inside a button). So the card is a `div` that holds the `details` and the buttons.
  Asking makes that card full width with the panel in it, and the pressed button keeps its height on the screen. A course without messages there has its name and the buttons only. `postsNotChecked` stays.

```css
.cards > :has(> [open]), .cards > .asking { grid-column: 1 / -1; }
.course-card > .ask-buttons { padding: 0 var(--s4) var(--s3); }
```

### מבחנים וציונים

| View | Card |
| --- | --- |
| הכול | `מבחן: בעוד 11 ימים · יום ג׳, 5 בינו׳ 16:00`, then `3 ציונים · 1 בלי ציון` |
| מבחנים קרובים | `מבחן סופי · מועד א'`, the date and time left, `מיקום: 204`, and `ועוד מועד: 2 בפבר׳` |
| ציונים | `3 ציונים · 1 בלי ציון` (one: `ציון אחד`) |

- A new grade is named: `חדש · בוחן 1: 90 / 100`. Change labels ("התאריך שונה") stay on the card. Last day to appeal within 7 days: `◷ ערעור עד יום ה׳, 7 בינו׳`.
- No average, and only numeric grades count as "ציונים".
- Forms and files are under their row in the open card. Closing must not lose typed text. Order: nearest exam, then newest grade.

### חומרי לימוד

- `25 חומרים` and the mark, then `חדש: שם הקובץ` or `עודכן לאחרונה: שם הקובץ`. With a study pack: `★ 3 בערכת הלימוד`. Inside: new and recent, study pack, all files.
- Order: new, recent, with a pack, the rest. "שאר הקורסים" and the full blocks go. Search results and the days filter stay direct lists.

### Behaviour

- Several may be open. Open cards are remembered between tabs and forgotten on reload. The order is fixed while the tab is open; changing the topic, view or days filter may sort again.
- Links into a card: a course id at the end of the address (`#tasks/1040`, `#tests/exams/1040`, `#tests/grades/1040`) opens the card, scrolls it under the tabs and focuses its summary; `history.replaceState` then removes the id. Unknown course: only the tab.
  Used by the late mark (first late course), the exam top card, and the notifications about exams, grades and appeals.
- The popup and the side panel stay as they are.

### To tell the user

A task or a starred file is one press further than today, except the next task, which is in the top card. מערכת שעות stays a table, because cards per course would hide which day is busy.

### Pictures

Real course colours, dark and light: each tab closed at 1440 and 400; late and soon in one course, long names, a course not loaded, 780; one card open per tab, two open in one row; "עזרה ושעות קבלה" closed and with the request panel, 1440 and 400;
the three views of מבחנים, a changed date, a new grade, the score form open; a new file, a pack, both; a days filter that hides something; arriving from the late mark.
