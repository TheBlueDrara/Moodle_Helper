# Lessons by day (1.3.0)

The view "שיעורים" in מערכת שעות shows a section per day with that day's lessons as cards, in order of time. Before, each course had a row across all days, and most of the screen was empty.

- **Stays:** the date filter, the notices, the footer, the exam calendar and "לפי סמסטר".
- **Must not get lost:** the Zoom link, "new", "now", a change notice, today's mark, the next lesson of a course that has none in the shown days, and a later lesson with a change notice.
- **Look:** the same as "לפי סמסטר" (`.sem`), one soft colour per course.
- **Data:** `lib/tabs.ts` stays as it is; only the view changes.

## Decided with `ux-expert`

1. **Card**, in this order: hours in bold with "חדש" beside them; the course name, a link to Moodle as today; room and Zoom link; the pill "מתקיים עכשיו"; the change notice. No "בעוד 3 ימים". A room of digits only reads "חדר 204", as in the picture the user saw.
2. **Day heading:** "יום א׳, 27 בדצמ׳". Today has the exam calendar's dark pill "היום", tomorrow a quiet "מחר". No band.
3. **Later lessons:** one last section, "בהמשך", with the same cards and the date as the first line. The rule for what is in it stays. Not there when empty.
4. **No Moodle match:** not on the cards. Once in the footer, for courses on screen only: "לא נמצאו ב-Moodle: … הודעות על שינוי בהם לא יסומנו כאן." Their colour is the one that "לפי סמסטר" gives.
5. **Layout:** `.sem` unchanged. Seven days wrap to two rows, a narrow window has one column. Headings and lists are real ones. The Zoom link's spoken name has the day and the hour.
6. The styles of the old table are deleted.
