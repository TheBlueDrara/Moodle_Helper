# Tests that only a Moodle message announces (1.4.0)

User, 2026-12-26: "there a missing test for law in 10.1 that is missing", about the exam calendar.

- **Why it was missing:** the calendar shows only the exam plan of מידע-נט. This test is a message in the course: "בוחן 2 נדחה ל-10.1".
- **Source:** titles of the saved messages only. The message itself is never opened, so the hour is not known.
- **A test:** a title with בוחן, מבחן or בחינה and one clear date, and not about preparing, grades, office hours, a review or a marathon.
- **Moved:** of the same test in the same course (same number), the newest message counts. "from A to B" means B. Cancelled: no date is shown.
- **Never as certain:** the tile says it comes from a message, and leads to it.
