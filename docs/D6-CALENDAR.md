# D6, first part: the calendar file

Status: designed by `ux-expert` (2026-12-24), built. One real import by the user is still open (checks A to C).
Changed after the review: the preview isolates only the site's text, not our labels, because titles ran backwards in Hebrew.

## Decisions by the main session (they win over the design below)

1. Scope as designed: open homework and exams only. Lessons, Zoom meetings and marathons stay out, and the screen says so.
2. Checks A to C at the end are done in a calendar before the feature is called done. Importing changes the user's own calendar, so
   the user does it, or approves it first.
3. **Checked against public pages (2026-12-24).** These change the design:
   - RFC 5545, 3.8.2.2: an event's end "MUST be later in time" than its start. So timed events have **no `DTEND` and no `DURATION`**, never an
     equal end. All-day events keep the next day as the end.
   - Google's help confirms the menu names in both languages (Settings, Import & export, Import) and that importing is done on a computer.
     It says nothing about importing the same file twice, so the "may create duplicates" wording stays.
   - No Apple page was found that confirms opening an `.ics` file from an email. **Leave `calPhone` out** until someone has tried it.

**Verdict: good to go, with a smaller scope.** The file holds open homework and exams only. Lessons, Zoom meetings and marathons stay out, and the screen says so. I read the code and looked at the existing screenshots of the What's next and Tests tabs. Nothing has been imported into a real calendar yet, so do checks A to C at the end before release.

## 1. Where it lives (must)

- A closed card, second in the What's next tab, under the existing card. Same pattern as `Needed.tsx`: `<section class="calendar card"><details><summary><h2>`.
- No dialog, and no button anywhere else.
- Title: **הוספת מועדים ליומן** / **Add dates to your calendar**.
- New files: `entrypoints/dashboard/Calendar.tsx` (screen) and `lib/calendar.ts` (pure functions that build events and the .ics text).
- `WhatsNext` returns a fragment: its current section, then `<Calendar …/>`. `Calendar` gets `yedion`, `items`, `courses` (tracker), `tasksFetchedAt`, `tasksLoading`, `tasksError` and the `exams` result of `chooseNext`. This reuses its saved data and its re-render when the tab is shown again. `App.tsx` does not change.
- Export or move `When`, `Notice` and `fullDate` from `WhatsNext.tsx`. Don't copy them.

## 2. The preview

Order inside the open card:

1. Intro, normal text (`calIntro`).
2. Two groups in `<div class="next-grid">`: homework, then exams. This gives two columns at 1100px and one at 400px with no new layout.
3. `calNotIncluded`, muted.
4. The download button (`class="primary"`).
5. `<div role="status">`, always mounted, for the result and import help.

**What goes in (must)**

| Group | Rows | Ticked |
|---|---|---|
| Homework | `groupHomework(items, now)`: `today`, `week`, `later` | All |
| Exams | `[exams.next, ...exams.more]` from `chooseNext`, all sittings | All |

- Overdue and closed work are never in the file, because the date has passed. If `groupHomework(...).overdue` is not empty, show `calOverdue` in the homework group.
- Both exam sittings are ticked. The sitting is in the title, and leaving one out silently would be worse than an extra event.
- **Single items (must):** each row has a native checkbox. Keep a set of *unticked* event IDs, so an item that arrives later starts ticked.
- **All in a group (should):** when a group has 2 or more rows, put one "Select all" checkbox above them, with `indeterminate` when only some are ticked. The student needs it to add just one new exam later without duplicates.
- **Many items:** show them all. No inner scroll, no "more" fold: anything folded could be exported unseen.
- **No events at all:** hide the button, `calNotIncluded` and the import help. The group notices explain why.
- **Nothing ticked:** the button is `disabled` and reads "(0)".

**One row (must).** The row shows the real calendar title, so the preview cannot differ from the file:

```
<li>
  <input type="checkbox" id=… />
  <label for=…>
    <When at time? />                          tomorrow · Thu 24 Dec 22:38
    <span class="cal-title" dir="auto">{event.title}</span>
    <span class="muted">room or "room not set" / all-day note</span>
  </label>
</li>
```

- No links inside the label.
- For an exam without a time, leave the time out and show `calAllDay`.
- Second muted line, exams only: `nextWhere` + room, or `examNoRoom` when the room is empty or "טרם נקבע".

## 3. How each kind appears in the calendar (must)

| | Homework | Exam with a time | Exam with a date only |
|---|---|---|---|
| Title | `הגשה: {title} · {course}` / `Due: …` | `מבחן: {course} · מועד {sitting} · {type}` / `Exam: … · Sitting …` | Same as exam |
| Start and end | Both at the deadline | Both at the start time | All day: that date, end is the next day |
| Location | None | Room, only if set | Room, only if set |
| Description | `calFromMoodle` date. `calMayChange`, then the Moodle link on its own line | `examAsOf` date. `examMayChange` `calNoEnd`, then `examNoRoom` if not set | Same, but `calAllDay` instead of `calNoEnd` |

- Leave out empty parts of the title, such as a missing sitting.
- The exam type is in the title because the מידע-נט page lists exams *and* submissions. It goes last, so a phone cuts it first.
- Course name: the short name for homework, as `TaskRow` does. For exams, drop a leading course number: `.replace(/^\d+\s+/, '')`.
- **No invented length.** Never write a one-hour exam.
- **No reminders in the file.** The student's calendar has its own, and the extension already reminds 3 days before.
- **Privacy:** never write grades, submission status, the student's name, exam scores or anything from posts.
- Text in the file is plain, with no invisible direction characters.

**File format (must)**
- Timed: UTC, `DTSTART:20261230T235500Z` and an equal `DTEND`. All day: `DTSTART;VALUE=DATE:20270104`, with dates from `israelDay`, never the computer's time zone.
- `VERSION:2.0`, `PRODID`, and `UID` and `DTSTAMP` on each event.
- CRLF line ends. Escape `\`, `;`, `,` and new lines. Fold lines at 75 bytes without splitting a Hebrew letter.
- UID for homework: `moodle-{id}@moodle-helper`.
- UID for exams: `exam-{encodeURIComponent(course|type|sitting)}@moodle-helper`, **without the date**, so a moved exam keeps its ID. If two saved exams share it, add `-2`, `-3`. Number them over the whole saved list, not only upcoming ones. Without this, one exam can overwrite another on import.
- Download: `Blob` of type `text/calendar;charset=utf-8`, a temporary `<a download>`, and revoke the URL after a minute.

## 4. Old, missing or failed data (must)

**Homework**

| State | Show |
|---|---|
| Loading, nothing saved | `loading` |
| Failed, nothing saved | Notice: `calNoTasks` in `<strong>`, then `nextTaskFailed` |
| Failed, saved data exists | Notice: `nextTaskFailed`, `savedData`, `updated` + date. The rows stay |
| Loaded, no upcoming homework | `calNoTasks`, normal text |
| Has rows | `calTasksHint` under the heading, so nobody thinks the whole semester is in |

**Exams.** Whenever there are no rows, a notice starts with `<strong>` `calNoExams`, followed by the reason:

| State | After the bold text |
|---|---|
| Not connected (`!yedion.access`) | Link to `#tests` with `testsConnect`. Never export saved exams in this state |
| Connected, never read | `nextExamsHint` + `YedionLink` |
| Page unreadable, nothing saved | `nextUnreadable` + `YedionLink` |
| All saved exams passed | `nextExamsPast` + `nextExamsHint` + `YedionLink` |
| Read, and the plan is empty | `nextNoExams`, then `testsReadAt` + date |

With rows: a `nextUnreadable` or `nextOld` notice above them, same rules as `WhatsNext`, and always `testsReadAt` + date below.

**Button while loading:** disabled with the text `loading` while `tasksLoading` is true or `yedion` is undefined. Otherwise the student could save a file from data that is about to be replaced. Do not wait for the slower course tracker.

## 5. After the download (must)

In the `role="status"` div:
- `calDone`, then `calTasks`: n · `calExams`: n. A "0" for exams is shown on purpose.
- The import help: `calGoogle` with its link, `calPhone`, and `calTip` (should).

Clear it when any checkbox changes. Focus stays on the button.

## 6. File name (must)

`moodle-calendar-2026-12-24.ics`, with today's date in Israel. English letters only, so no system garbles it.

## 7. New texts

| Key | Hebrew | English |
|---|---|---|
| `calTitle` | הוספת מועדים ליומן | Add dates to your calendar |
| `calIntro` | כאן מורידים קובץ ומייבאים אותו ליומן. הקובץ לא מתעדכן לבד, ולכן שינוי במועד לא יופיע ביומן. ייבוא נוסף עלול ליצור כפילויות: כדאי להוריד את הסימון ממה שכבר ביומן. | Download a file and import it into your calendar. It does not update by itself, so a changed date will not show there. Importing again may create duplicates: untick what is already in your calendar. |
| `calTasks` | מטלות | Homework |
| `calExams` | מבחנים | Exams |
| `calTasksHint` | מטלות להגשה ב-60 הימים הקרובים. | Homework due in the next 60 days. |
| `calOverdue` | מטלות שהמועד שלהן עבר לא נכנסות לקובץ. | Homework past its due date is not in the file. |
| `calAll` | בחירת הכול | Select all |
| `calNoTasks` | בקובץ לא יהיו מטלות. | The file will have no homework. |
| `calNoExams` | בקובץ לא יהיו מבחנים. | The file will have no exams. |
| `calAllDay` | אין שעה, ולכן האירוע יהיה לכל היום. | No time is listed, so this is an all-day event. |
| `calNotIncluded` | לא נכללים: שיעורים, מפגשי Zoom ומרתונים. הקובץ נוצר במחשב שלך ולא נשלח לשום מקום. | Not included: lessons, Zoom meetings and marathons. The file is made on your computer and is not sent anywhere. |
| `calDownload` | הורדת קובץ ליומן | Download calendar file |
| `calDone` | ההורדה התחילה. | Download started. |
| `calGoogle` | יומן Google, רק בדפדפן במחשב: הגדרות ← ייבוא וייצוא ← ייבוא. האירועים יופיעו גם בטלפון עם אותו חשבון. | Google Calendar, only in a computer's browser: Settings → Import & export → Import. The events also show on a phone with the same account. |
| `calGoogleLink` | פתיחת יומן Google | Open Google Calendar |
| `calPhone` | אייפון: אפשר לשלוח לעצמך את הקובץ במייל ולפתוח אותו בטלפון. | iPhone: email the file to yourself and open it on the phone. |
| `calTip` | כדאי לייבא ליומן חדש ונפרד. כך אפשר למחוק הכול בבת אחת ולייבא מחדש. | Tip: import into a new, separate calendar. Then you can delete it all at once and import again. |
| `calDue` | הגשה: | Due: |
| `calExam` | מבחן: | Exam: |
| `calFromMoodle` | לפי Moodle, נבדק ב: | From Moodle, checked on: |
| `calMayChange` | ייתכן שהמועד השתנה. | The date may have changed. |
| `calNoEnd` | שעת הסיום לא ידועה. | The end time is not known. |

- Button text: `calDownload` + ` (n)`, for example "הורדת קובץ ליומן (8)".
- `calGoogleLink` is a plain link to `https://calendar.google.com/`, with `target="_blank" rel="noreferrer"`.

## 8. Look and access

CSS (must). Reuse the existing variables, no new colours:
- Add `.calendar` to the existing selectors `.needed summary h2`, `.next h3` and `.next .notice`.
- `.calendar li { display: flex; align-items: flex-start; gap: var(--s2); }`
- `.calendar label { display: block; flex: 1; min-inline-size: 0; cursor: pointer; }` and `label > span { display: block; }`
- `.calendar label::first-letter { text-transform: uppercase; }`, as `.next li` does for "tomorrow".
- `.calendar input { flex: none; inline-size: 20px; block-size: 20px; margin: 0; accent-color: var(--accent); }`
- `.calendar .primary { margin-block: var(--s3); }`

Keyboard and screen reader (must):
- Everything is native: `summary`, checkboxes, button. Tab order follows the reading order, and Space ticks.
- Group headings are `<h3 id>` with the number of rows, "מבחנים (13)". Each `<ul>` has `aria-labelledby` to its heading.
- The "Select all" checkbox has `aria-label` "בחירת הכול: מבחנים".
- Wrap dates, rooms and counts in `<bdi>`, as elsewhere.

## 9. Tests

**Unit, `lib/calendar.ts` (must):**
- Escaping, and folding a long Hebrew title.
- UTC time in winter and in summer.
- An all-day date with the computer set to Los Angeles.
- Two exams with the same course, type and sitting get different UIDs. A moved exam keeps its UID.
- A room of "טרם נקבע" gives no `LOCATION`.
- Overdue, closed and Zoom items are left out.

**E2E, Hebrew and English (must):**
- Untick one item, download, then check the file name and that the item is missing.
- Not connected: `calNoExams` is visible and the file has no exam.

**Existing tests:** a new `summary` and new `details` now exist in this tab. Check for locators that search the whole page. Those under `section.next` are safe, because the new card is a separate section.

## Keep

- `section.next` as it is: the quick answer stays first and the calendar card stays closed.
- The bold day before the date, the "read at" lines, and every existing notice text, unsoftened.

## Left out

- **Lessons:** only the next 10 are saved, so it would look like a full timetable and stop suddenly.
- **Zoom:** not deadlines, and the popup already shows the next one.
- **Marathons:** the date is a guess from a title, and there is no time. This is the easiest one to add later, as all-day events.
- Reminders in the file, remembering what was exported, choosing a calendar app, and automatic sync.

## Check by hand before release

- **A.** Import into Google Calendar on a computer. Do events with equal start and end show clearly? If they are dropped or unreadable, come back to me before adding a length.
- **B.** Import the same file twice. The texts only say "may create duplicates", so they hold either way.
- **C.** Compare the menu names in `calGoogle` with the real Hebrew and English screens. Also open the file from an email on an iPhone, if one is available.

## Screenshots I want

Each in Hebrew and English, light and dark, at 1100px and 400px:
1. Card closed, under the What's next card.
2. Open, with homework, a timed exam, a date-only exam and a room not set. One row unticked, so "Select all" shows the mixed state.
3. 13 exams and long names.
4. Not connected to מידע-נט.
5. Old data: failed homework update and unreadable exams page, with rows.
6. After the download, with the import help.
7. Nothing at all: no homework and no exams.

Plus one picture of keyboard focus on a checkbox, and one of the events inside Google Calendar.

**Skipped or not checked:** no import was tested. Google's menu names, the iPhone steps and the claim that Google shows zero-length events are from general knowledge. The main risk for the student is a moved exam that stays wrong in their calendar. That is why the warning is in the intro and in every event.
