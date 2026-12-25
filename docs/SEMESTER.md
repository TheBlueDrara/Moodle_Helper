# Next semester's timetable and courses (0.39.0)

Asked by the user on 2026-12-25: "do add to plan to see next semesters calander and classes".

## Seen on the real site (2026-12-25, 18:48, by looking only)

- **Screen:** מידע-נט, menu "רשימת מערכת שעות" (`fireflyweb.aspx`, heading "רשימת מערכת שעות"). A form with two lists, then "ביצוע", which only shows the result on the same page.
- **Form:** `#R1C1` year (the present one is chosen), `#R1C2` semester: `1` (chosen), `2`, `3` summer, `0` "שנתי". They are native `select`s hidden behind a widget; setting the value with a `change` event works.
- **"שנתי" gives both semesters in one list**, so one load is enough. Semester ב of this year is published already. An empty semester (summer) shows no table.
- **Result:** `.Table.WithSearch`, header `.row.Th`, one `.row.Tr.Father` per lesson of the week, 13 `.col` cells. Each cell starts with a `.LabelIn` span ("סמסטר:", "שם הקורס :", "יום ושעות :", …), so read by label, not by place.
- **Cells:** semester "א"/"ב"; course code; name; kind "שעור (מקוון)" or "שעור ותרגיל (פרונטלי )"; lecturer; credits; weekly hours; "יום ראשון 19:15 - 16:00", with the END first; room; subject code; school; site; syllabus.
- **Special values:** "-" or "יום שני -" when a course has no hours. A name may end in "*** יש חפיפה בשעות ***" when two lessons overlap. A tutorial's name starts with "תר'".
- The table's HTML, without inputs and addresses, is in `private/timetable-list.html` (personal, never in git).
- There are no dates: neither the first day of a semester nor holidays.

## Plan (main session)

1. **Read** the list with the content script whenever that screen is open, and with one press on a button in the timetable tab, the way the exam dates are loaded: open מידע-נט, the menu, "שנתי", "ביצוע". Saved as `timetable`, with the time it was read. The lecturer is not saved: nothing shows it.
2. **Show** it in the timetable tab as a view of its own: the fixed week of a semester, by day. The next semester first while it has not begun, and the present one as the other choice.
3. **No dates are made up:** the week has days and hours, without dates, and says that rooms and hours may still change.
4. **An overlap** that the college marks is shown on both lessons.
5. A lesson that is "מקוון" says Zoom, without a link: the courses of next semester are not in Moodle yet.
6. The present lessons, with their dates and changes, stay as they are.

## Design (`ux-expert`, 2026-12-25; decisions of the main session included)

**View.** Third chip in the timetable tab, after "מבחנים": `לפי סמסטר`, address `#week/semester`, no count.

**Semester.** Where the other views have the date filter: two chips `סמסטר א׳`, `סמסטר ב׳` (group label `בחירת סמסטר`, the chosen one `aria-current="true"`). Opens on ב when it has lessons, otherwise א. Never "הסמסטר הבא": no start dates are known. The choice is not saved.

**Week.** One column per day that has lessons: `h3` `יום א׳`, then a `ul` by start hour. No dates, no empty days.

```css
.sem { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); gap: var(--s5) var(--s4); margin-block-start: var(--s5); }
.sem h3 { font-size: var(--fs-m); }
.sem li { margin-block-start: var(--s3); padding: var(--s3) var(--s4); overflow-wrap: anywhere; }
.sem b, .sem .muted { display: block; }
```

**Lesson** (`li.item` with the course's colour): 1. bold hours, start first (`<bdi dir="ltr">16:00–19:15</bdi>`); 2. the course name without the `***` text; 3. muted: the room, or `מקוון` instead of it (not "Zoom": the college doesn't say so); 4. an overlap: `<span class="pill warn">! חפיפה בשעות</span>` on each lesson the college marks. Site only when the semester has more than one. No room: `החדר עוד לא נקבע`; when no lesson has one, once in the foot.

**Tutorials:** without "תר'" in the name, `תרגול` first in the muted line, and the main course's colour.

**No hours.** Last column, `h3` `בלי שעות`: the name, and the day if known.

**Colours.** A course matched in Moodle keeps its colour. The others get free ones through `assignSlots`, for this view only, never saved.

**Never loaded.** `.box`: `המערכת של שני הסמסטרים תופיע כאן אחרי טעינה ממידע‑נט.` and the main button `טעינת המערכת`; progress and errors as for the exam dates. Not connected: today's `ConnectBox`.

**Empty semester.** `.box`: `במידע‑נט עוד אין שיעורים לסמסטר ב׳.` (or א׳).

**Foot,** muted: `השעות והחדרים עוד יכולים להשתנות. חגים ושינויים לא מופיעים כאן.`, then `נקרא ממידע-נט: <date>` and a quiet button `עדכון המערכת`.

**Failed read, or older than 30 days:** the amber notice above the week, which stays.

**Read only on the button's own way,** never when the user has the screen open: there another year or one semester may be chosen, and it would replace the full list.
