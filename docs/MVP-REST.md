# The rest of the MVP (1.1.0)

User, 2026-12-25, about the AI question, the NotebookLM pictures and the final grades: "this should be part of mvp".

## A. Course grades from מידע-נט

**Source:** menu "רשימת ציונים" in מידע-נט. Before "ביצוע": `#R1C1` = `-1` (all years) and `#R1C2` = `0` (whole year). One press gives every year. Seen 2026-12-25: 28 cards, 26 "טרם", one "זכוי", one "פתיחת מחברות סריקה", no number yet.

**Structure:** per semester a `details` with `summary h3` "שנה תשפ"ז סמסטר א"; inside, `.Box_ph.card`: `h2.pagetitle` (code, then name), `.InRange` (credits / hours / "מועד 1"), `.InRange` (kind: שעור, תירגול, Moodle, מבחן אמצע 1), lecturer, `strong` "ציון: טרם", maybe a button, "תאריך אחרון לערעור:" with a date or nothing.

**Saved** (`courseGrades`): semester heading, course name, kind, sitting, the grade as written, the appeal date. Never the code, the lecturer or the credits. Read only on the button's own way, removed with the other מידע-נט data.

**Rule:** exactly "טרם" (or an empty grade) is only counted. Any other word is a row, shown as the college wrote it. Never an average.

**In the course's card** ("הכול" and "ציונים"):
- Closed, numbers only: `card-line shut`, `ציון קורס: 88`; several: `2 ציוני קורס`.
- Open: the first `.part`, `h3` `ציוני קורס`; a row: kind · מועד 1 | last appeal date | the grade.
- With a date filter: the same rule as for מידע-נט tests.

**Only under "ציונים":**
- Rows with no matching Moodle course: one closed fold under the cards, `קורסים נוספים (12)`, grouped by semester.
- Foot: `ברשימת הציונים במידע-נט: 26 עוד בלי ציון.`, `ציוני הקורס נקראו: <date>`, quiet button `עדכון ציוני הקורס`.
- Never loaded: `.box`, `ציוני הקורס יופיעו כאן אחרי טעינה ממידע-נט.`, main button `טעינת ציוני הקורס`. Not repeated under "הכול".
- First read failed: the same box with `לא הצלחנו לטעון את ציוני הקורס. אפשר לנסות שוב.`

**Amber notices** in both views, when saved rows are on screen: failed `nextUnreadable`; over 30 days `ציוני הקורס לא עודכנו לאחרונה. ייתכן שפורסם ציון חדש.`

**Never a false "none":** `gradesEmpty` and `testsEmpty` only after this list was read. Calm cards: `לא נמצאו מבחנים או ציונים`.

## B. Moodle's own questions at hand-in

The user: "when we send a file it also asks if we used AI we need to choose no, and than write our name in one of the fields". The real form was never found, so any standard extra field is supported, with Moodle's own words.

**Place:** under the file box and its limits, seen before a file is chosen. `h4` `שאלות של Moodle`. Moodle's order, the statement last.

| Field | Control |
|---|---|
| Radio | `fieldset`, Moodle's label as `legend` |
| Select | first option `בחירה…`, empty value |
| Tick, statement | checkbox beside the full text |
| Short / long text | input / `textarea rows=4` |

- Labels word for word, `dir="auto"`, Moodle's help text under them. Only optional ones are marked: muted `(לא חובה)`.
- **Moodle's own preselection is ignored.** Every radio or select needs an answer, even an optional one, or its default would be sent as the student's declaration.
- The name is filled in only when the label clearly means the student's name (`שם`, `שם מלא`, `שם הסטודנט`), never "שם הקובץ". It comes from the form's own `author` setting. Under it: `מולא לפי השם שלך ב-Moodle. אפשר לשנות.`
- **Leads to Moodle, as before:** questions that depend on another answer, rich text editors, extra file fields, lists with several answers, date pickers, passwords, unknown hidden fields, and anything not in the table.
- Answers are never saved or logged.
- A link inside a statement stays a link (http/https only, new tab). No other HTML is kept.

**Before sending:** `#hand-ask` also says `התשובות שלמעלה יישלחו ל-Moodle בשמך.`

**Press with something missing:** nothing is sent, the button is never disabled, the focus goes to the first missing field. `.field-error`, `aria-invalid`, `aria-describedby`, cleared on change: `צריך לבחור תשובה.`, `צריך למלא את השדה.`, `צריך לסמן כדי להגיש.` Beside the button, `role="status"`: `לא נשלח כלום. חסרות תשובות.`

**The questions changed at the second reading:** `השאלות ב-Moodle השתנו. לא הוגש כלום, וצריך לענות שוב.` Only answers whose question and options are identical are kept.

**Cancel, login or error before the save:** the answers stay, like the file.

**Keyboard:** native controls. Enter in a text field never sends. Escape, or opening another task, closes the panel only when there is no file and no answer (the filled-in name does not count).

```css
.hand-in .opts { display: flex; flex-wrap: wrap; gap: 0 var(--s5); }
.panelbox.hand-in :is(input[type='text'], select) { display: block; box-sizing: border-box; inline-size: min(100%, 24rem); min-block-size: 34px; margin-block-start: var(--s2); border: 1px solid var(--control); border-radius: 6px; background: var(--bg); color: var(--text); font: inherit; font-weight: 400; }
.panelbox.hand-in [aria-invalid='true'] { border: 2px solid var(--bad); }
.hand-in fieldset:has([aria-invalid='true']) { padding-inline-start: var(--s3); border-inline-start: 2px solid var(--bad); }
```

## C. Real NotebookLM pictures

Steps 3 and 4 of the guide. The list of shots and what must be cropped out: [DOWNLOADS.md](DOWNLOADS.md).
