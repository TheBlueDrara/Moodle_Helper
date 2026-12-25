# Tests that only a Moodle message announces (1.4.0)

User, 2026-12-26: "there a missing test for law in 10.1 that is missing", about the exam calendar.

- **Why it was missing:** the calendar shows only the exam plan of מידע-נט. This test is a message in the course: "בוחן 2 נדחה ל-10.1".
- **Source:** titles of the saved messages only. The message itself is never opened, so the hour is not known.
- **A test:** a title with בוחן, מבחן or בחינה and one clear date, and not about preparing, grades, office hours, a review or a marathon.
- **Moved:** of the same test in the same course (same number), the newest message counts. "from A to B" means B. Cancelled: no date is shown.
- **Never as certain:** the tile says it comes from a message, and leads to it.

## Reading a title

- Test word: בוחן, מבחן, בחינה as a whole word, with the usual prefixes. Its number, if any, is directly after it and is not part of a date ("בוחן 1/12/26" has none).
- Never: titles about grades or results, office hours, a marathon, a review, practice or an example, preparing, or "before" a test. A missing test is better than a wrong date.
- One date, or in a moved test the date after "ל". Two dates otherwise: not used.
- With a number: the newest message of that number counts, also when it only says moved or cancelled without a date (then nothing is shown). Without a number: a message that moves or cancels replaces the earlier ones without a number; others stand beside each other.
- A task or quiz whose title starts with a test word, still open and with a deadline ahead, counts too, with its hour as a deadline. Same number and another day: a message that moves wins, else the task.
- Same course and day in the exam plan of מידע-נט: only that exam is shown.

## Screen (`ux-expert`, 2026-12-26)

- **Tile:** solid outline in the course's colour, `.cal .exam.told { border: 2px solid var(--edge, var(--c, var(--control))); background: var(--surface); }`. Lines: course; `בוחן 2 · השעה לא ידועה` (a task: `עד 23:59`); `לפי הודעה ב-Moodle ↗` or `לפי מטלה ב-Moodle ↗`. The soon pill stays. It opens the message or task on Moodle in a new tab.
- **Spoken:** the visible words in order, the date, the days left, `נפתח בלשונית חדשה`; the arrow is `aria-hidden`.
- **"המבחן הבא"**, dashboard and popup: such a test when it is the earliest and the exams of מידע-נט were loaded; same source line and link, no hour. Never loaded: today's "waits" text.
- **מידע-נט never loaded:** the box stays, tiles below it, text `מוצגים רק מבחנים שנמצאו ב-Moodle. מועדי המבחנים ממידע-נט עוד לא נטענו.` The folded line says `3 שבועות בלי מבחנים ידועים`, and the lines of free days are left out.
- `examsEmpty` depends on the exams of מידע-נט only.
- **Not now:** the list under מבחנים, the calendar file, reminders.
