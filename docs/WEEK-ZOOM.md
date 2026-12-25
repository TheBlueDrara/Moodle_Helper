# Zoom on Sunday lessons, a shorter timetable, and a שעת קבלה button that is seen (0.38.0)

Asked by the user on 2026-12-25, with two pictures of the timetable: "here in the next class if the class is on sunday add a zoom link to the class as all classes on sun day are taking place via zoom. and you can remove the another classes as its not needed to know, do add to plan to see next semesters calander and classes, and again where is the feature to send a proffesor an email via moodle and ask for a שעת קבלה?"

## Seen in the saved data (2026-12-25)

- The Sunday lessons have the room "כיתה וירטואלית" and no Zoom meeting in Moodle's calendar, so today they get no link.
- Their courses do have a `zoom` activity in the course list (`searchIndex`), and its name tells the day: "… יום א', 19:30-21:00", "… יום א 16". The same course also has Zoom items for Monday, for a שעת קבלה and for recordings.

## Plan (main session)

1. **Which lessons:** on a Sunday, or with a room that says it is virtual. A Zoom meeting from Moodle's calendar at that hour still wins.
2. **Which link:** the course's `zoom` items, without those about a שעת קבלה or recordings and without those that name only other days. One that names the lesson's day wins, and among several the one with the lesson's hour. Exactly one must be left. Otherwise there is no guess: the link goes to the course page and says so.
3. **Where:** the lesson in the timetable, the "next lesson" card at the top, the popup and the side panel. No new request: the list is there already.
4. **"שיעורים נוספים" goes away.** A course whose next lesson is after the shown days still says when it is.
5. **The שעת קבלה button** is only under one filter of the messages tab, and the user has asked where it is three times. It gets a place that is seen without looking for it. The help guide `ask` and its pictures follow.
6. **Courses with nothing get a card too** (user, about the grey line "אין הודעות: … הנושא נקבע לפי הכותרת בלבד…": "instead of this just add the missing coureses and write there is no messges currntly"). The line goes, with its explanation of the topics. Such a card comes after the others, says "אין הודעות כרגע" and has nothing to open. Not under a topic or a date filter. The other tabs have the same line (`tasksNone`, `testsNone`, `filesNone`, `weekNone`) and get the same change. A course that was not checked or failed never says "none".

## Design by `ux-expert`, 2026-12-25

### 1. Zoom
**Must**
- **Room text:** if it says "virtual", replace it with the Zoom link. A real room always stays: `204 · Zoom`.

| | Certain link | No certain link |
|---|---|---|
| Timetable (`Place`) | `Zoom` (as today) | `Zoom בדף הקורס`, to the course page |
| Top card | `קישור ל-Zoom` | `Zoom בדף הקורס` |
| Popup | the whole row opens it, as today; its text is `קישור ל-Zoom` | the row opens the timetable; `Zoom בדף הקורס` is a separate link in `below` |

- No matched course: plain `Zoom`, no link.
- **Top card:** put the link in `marks`, beside `ChangeLink`. It then sits outside `.main` and above its overlay. Drop "Zoom" from `what`. `aria-label`: visible text + `: ` + course.
```css
.tile .zoom { padding: var(--s2) var(--s3); border: 1px solid var(--control); border-radius: 6px; font-size: var(--fs-s); font-weight: 600; }
.tile .zoom:hover { text-decoration: underline; }
```

### 2. Timetable without "שיעורים נוספים"
**Must**
- A course with no lesson in the shown days gets one line from its first later lesson, using today's `.later` markup without the fold: `יום א׳, 3 בינו׳ 19:30–21:00 · Zoom`. "בעוד 7 ימים" stays under the name.
- A later lesson with a change notice or a "חדש" mark also keeps its line, or a warning disappears.
- Date filter: same rule, within the range. If the range has more than seven lesson days, add `p.muted.range`: `מוצגים 7 ימי הלימוד הראשונים בטווח.`

### 3. שעת קבלה
**Must**
- **Place:** the dashboard header, so it shows on every tab. First in `Header`'s `children`, before "סימון הכול כנצפה": `<a class="button" href="#posts/help">`.
- **Words:** `שעת קבלה ומייל למרצה`. At 62rem and below, hide ` ומייל למרצה` visually with the `.sr` rules, so screen readers keep it.
- **Look:** 1440 full label; 780 and 400 `שעת קבלה`. At 400 it shares the buttons' line, by my estimate just fitting; let it wrap.
- **Opens:** the existing course list in the messages tab. Above the cards, an `h3` (`--fs-l`): `לאיזה מרצה לפנות?`. The two buttons and the panel stay in each card, only in this view.
- **Filter:** the chip stays, renamed `שעת קבלה ומייל למרצה`. Use a new key: `topicHelp` also names the topic in message rows and must stay.
- `askContact` becomes `מייל למרצה`. Keep "פניה למרצה" in `askManual` and `askManualEmpty`: they quote Moodle's button.

**Should:** the same link in the popup's quick links, to `dashboard.html#posts/help`. Update the `ask` guide text and pictures.

### 4. Courses with nothing
**Must**
- Use `CourseCard` without children, after the other cards, built only from `tab.empty` (checked courses). Unchecked or failed courses keep their warning.
- Only in the "הכול" view with no date filter. If every course is empty, keep today's single box.

| Tab | Card text | Grey line |
|---|---|---|
| Messages | `אין הודעות כרגע` | all of it goes, `topicHint` too |
| Tasks | `אין מטלות כרגע` | only the graded-work link stays; keep the `listed && !partial` condition |
| Tests | `אין מבחנים או ציונים כרגע` | the "נקרא ממידע-נט" date and the average line stay |
| Files | `אין חומרים כרגע` | goes |
| Timetable | no rows | drop `weekNone`; keep the read date and `lessonChangeHint` |

- **Look:** `.flat` already has no arrow or press. Text is `card-line muted`; pass `class="calm"`:
```css
.course-card.calm { --soft: 8%; }
@media (prefers-color-scheme: dark) { .course-card.calm { --soft: 12%; } }
```
  Put it after the base `.item` rules. The colour edge stays.
- **שעת קבלה:** these cards need no buttons, because the buttons live only in the view from section 3, which already lists every course.

**Nice:** none.

**Not checked:** header width at 400 and 780 in Segoe UI, contrast of muted text on the calm cards (paler than today's, so I expect it to pass), and the real Zoom item page. After building, send pictures of the header at 1440, 780 and 400, a Sunday card with and without a certain link, and calm cards in light and dark.

## Next semester (later, needs a look at the real site first)

מידע-נט's home page, which is read today, lists only the next ten lessons or so. To find out in Claude's window, by looking only: which screen shows the whole timetable, whether it can show semester ב, and from when the college publishes it. Courses in Moodle carry their semester in the name ("2027 א", "2027 שנתי").
