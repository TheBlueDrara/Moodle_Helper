# Friendlier texts where data is empty (0.36.0)

Asked by the user on 2026-12-25, about the card "מבחן · עוד לא נטען": "also do a clean up, add devault values to emptry data that are nicer and more informatice than not loaded or missing ect. do that to everything you see".

The rule: an empty place says what will be here and the next step. Four cases stay apart: never loaded, really nothing, old or failed, and not decided by the college yet. "None" is never said when the extension only doesn't know.

## Design by `ux-expert`, 2026-12-25

Cases: **N** never loaded, **0** really nothing, **F** old or failed, **C** not decided by the college.

### 1. Texts (must, unless marked)

| Key | Where | Today | New | Case, next step |
|---|---|---|---|---|
| `lessonWaits` (new) | Lesson card | עוד לא נטען | `יופיע כאן אחרי כניסה למידע-נט` | N, card opens `#week` |
| `examWaits` (new) | Exam card | עוד לא נטען | `יופיע כאן אחרי טעינה ממידע-נט` | N, `#tests/exams` has the load button |
| `taskWaits` (new) | Task card, no `tasks.data` | הרשימה לא עודכנה | `תופיע כאן אחרי עדכון מ-Moodle` | N, `#tasks` |
| `lineOld` (new) | Lesson and exam cards, where `nothingAhead` returned `lineStale` | הרשימה לא עודכנה | `המידע לא עדכני, כדאי לעדכן` | F, same links |
| `lineLessonsPast` | Card | השיעורים שנשמרו עברו | `השיעורים שנטענו עברו, כדאי לעדכן` | F |
| `lineExamsPast` | Card | המבחנים שנשמרו עברו | `המבחנים שנטענו עברו, כדאי לעדכן` | F |
| `linePartial` | Task card | ייתכן שחסר מידע | `לא כל הקורסים נבדקו` | F |
| `weekMissing` | Week tab | עוד לא נטענה | `מערכת השעות תופיע כאן אחרי כניסה למידע-נט.` | N, existing button |
| `examsMissing` | Tests, exam calendar | עוד לא נטענו | `מועדי המבחנים יופיעו כאן אחרי טעינה ממידע-נט.` | N, existing button or link |
| `coursesNotLoaded` | Five tabs | הקורסים לא נטענו. | `הקורסים יופיעו כאן אחרי עדכון מ-Moodle.` | N/F, the notice above stays |
| `noCourses` | Tasks | לא נמצאו… | `לא נמצאו קורסים ב-Moodle. קורס חדש יופיע כאן.` | 0 |
| `tasksUnknown` | Tasks | לא ניתן לדעת… | `רשימת המטלות לא עדכנית, וייתכן שיש מטלות חדשות. כדאי לרענן.` | F |
| `courseNotLoaded` | Task and recording cards | לא נטען | `לא נטען, כדאי לנסות שוב` | F, stays amber |
| `recPartly` | Recording card | חלק לא נטען | `חלק לא נטען, כדאי לנסות שוב` | F, stays amber |
| `recNoneCourse` | Recording card | אין הקלטות | `עדיין אין הקלטות` | 0 |
| `recNone` | Recordings | לא נמצאו… | `עדיין אין הקלטות בקורסים שלך. הקלטה חדשה תופיע כאן.` | 0 |
| `recNoLink` | Recording row | אין קישור | `הקישור חסר ב-Moodle` | C |
| `postsEmpty` | Posts | אין הודעות בלוחות… | `עדיין אין הודעות. הודעה חדשה תופיע כאן.` | 0 |
| `testsEmpty` | Tests | אין עדיין… | `עדיין אין מבחנים או ציונים. הם יופיעו כאן אחרי שיפורסמו.` | 0 |
| `gradesEmpty` | Tests | לא נמצאו ציונים. | `לא נמצאו ציונים. ציון חדש יופיע כאן.` | 0; keep "לא נמצאו", not every course may have been checked |
| `examsEmpty` | Tests, exam calendar | לא נמצאו… | `לא נמצאו מבחנים קרובים במידע-נט. מבחן חדש יופיע כאן אחרי עדכון.` | 0 |
| `filesEmpty` | Files | לא נמצאו… | `לא נמצאו חומרים בקורסים. קובץ חדש יופיע כאן.` | 0 |
| `examNotSet` | Exam room | טרם נקבע | `עוד לא נקבע` | C |
| `roomNotSet`, `examNoRoom` | Popup, reminder, calendar file | החדר טרם נקבע | `החדר עוד לא נקבע` (keep the second sentence of `examNoRoom`) | C |
| `gradeNotYet` (new) | `Grade` in Tests | — | `עוד אין ציון` | C |
| `gradeAlertsNever` | Settings | עדיין לא נבדקו… | `הבדיקה הראשונה תושלם לבד, כש-Chrome פתוח ויש חיבור ל-Moodle.` | N |
| `loading` | Everywhere | טוען… | `טוענים…` (`searchLoading`: `טוענים את רשימת הפריטים מהקורסים…`) | should |

**Stay:** `lineNoLesson`, `lineNoExam`, `lineNoMore`, `newNoDate`, `examCalNoHour`, `nextOld`, `alertPartial`, `tasksPartial`, `postsEmptyPartial`, and `lineStale` (task card with old data, and the pill beside an own task).

### 2. Behaviour
1. **Must, a real mistake: `popup/Report.tsx:205`** says "אין מטלות פתוחות 🎉" also when the list failed, is over a day old, or was never loaded and there are only own tasks. Say it only when `cache` exists, there is no `error`, and it is under a day old. Otherwise, once loading ended, show `tasksUnknown`.
2. **Must, cards:** with `lessonWaits`, `examWaits` and `taskWaits` the label is `nextLesson`, `nextExam`, `lineNextTask`, so it reads "המבחן הבא · יופיע כאן אחרי טעינה ממידע-נט".
3. **Must, popup `Next.tsx`:** build the quiet lines from the same keys: `nextLesson` + `lessonWaits` + ".", `nextExam` + `examWaits` + ".". Links stay.
4. **Must, dates:** leave the cell out when there is no date (`Posts.tsx:103`, `Tasks.tsx:60`, `Tests.tsx:441, 475`), with its `Cap`. The `dated` props can then go.
5. **Must, no courses at all:** Recordings says "no recordings" and Posts shows nothing. Both: `noCourses`.
6. **Should, empty topic:** after `topicEmpty` add a link to `#posts`: `לכל ההודעות`.
7. **Date filters:** no new button. `הצגת כל התאריכים` already appears right above the box.
8. **Should, exam reminder without an hour** (`lib/alerts.ts:76`): use `examCalNoHour` instead of `examNotSet`, and drop the "שעה:" before it.

### 3. Merge and delete
- `lineMissing`: replaced by the three "Waits" keys.
- `tasksDatesEmpty`, `examsDatesEmpty`, `gradesDatesEmpty`, `testsDatesEmpty`, `filesDatesEmpty`, `weekDatesEmpty`, `recDatesEmpty`: all become `datesEmpty` = `אין מה להציג בתאריכים האלה.` The third value in `DATE_LINES` goes too.
- `recNotLoaded` → `courseNotLoaded`. `recWaiting` → `loading`.
- `noHomework` → `noOpenHomework`, with ` 🎉` added in the popup.
- `examCalLoad` → `calLoadExams` (same text).
- `nextLessonsHint`: delete; `weekMissing` now says it.
- `dateUnknown`: delete.

### 4. Layout
- **Should:** in `Week.tsx` the never-loaded block becomes `<div class="box">` instead of an amber `.notice`, as in Tests: nothing failed. Real failures stay amber.
- **Should:** the three "Waits" lines are calmer than real data. Class `state wait`: `.tile .state.wait { font-weight: 400; }`
- **Nice:** after card states that have a next step (Waits, `lineOld`, both "Past"): `<span aria-hidden="true"> ←</span>`.

### Not checked
- Code only, no pictures. At 780 px the card lines will probably wrap to two; look at that first.
- `tests/e2e/extension.spec.ts` contains some of the old texts and needs updating.
- I did not go through the texts of handing in, asking for a session, or the download panel, beyond `nbCant_unknown`, which can stay.
