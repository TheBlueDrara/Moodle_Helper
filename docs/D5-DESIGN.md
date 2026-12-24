# D5 design: search and the new grade alert

Status: built and committed (2026-12-24). The user approved starting after seeing the tabs. The kind labels in the results were later replaced
by plain text, and some texts changed after the `ux-expert` review; the code is right where they differ.

## Decisions by the main session (they win over the design below)

1. **Place:** the search card is the first card inside the **Courses** tab, above "My courses". Not on the other tabs.
2. **Names:** results show the short course name (`fullName` in `title`), using `withShortNames`. Matching looks at the full name too, so searching
   for a lecturer finds the course. The saved list holds Moodle's full names; short names are never saved.
3. **Field names, checked on the real site** (one course): `core_courseformat_get_state` gives `section[]` with `id`, `title`, `visible`,
   `sectionurl`, and `cm[]` with `id`, `name`, `sectionid`, `module`, `uservisible`, `url`. IDs are strings. `url` is missing on 13 of 54
   items there. New fields must be optional in the schema, so "What's new", which shares the call, can't break when one is missing.
4. **Links:** item links go through `safeUrl`. Names go through `plainText`.
5. **Clicking a grade notification** opens `/dashboard.html#new`. `grades:` is handled in `openReminder` before the Moodle branch.
6. **One writer at a time:** the grade check and `loadTracker` both write `knownGrades`, so they must never overlap. Run them through one queue in
   the background worker. `loadTracker` merges its grades per course and leaves failed courses alone.
7. **The grade check** runs only from the 30-minute alarm, after a refresh that succeeded, when alerts are on and the last try is over 6 hours old.
   Its failure must not affect the refresh result, the badge or the reminders.
8. **"New" means:** the course has an entry, and the activity's grade is set and differs from the saved one. An empty or "-" grade is no grade.
   Use the same reading of a grade as the tracker does.
9. **The query and what was clicked are never saved.** The list is saved under one key with its `baseUrl`, and ignored for another site.
10. **Opening a result can mark it as done in Moodle**, so nothing opens by itself, also not on Enter.

**Verdict:** good to go with the musts below. Search lives in the dashboard only. The grade alert is one summary notification, without the grade, with its own switch. I read the code and existing screenshots; nothing was run.

## 1. Search

**Must**
- **Loading:**
  - New worker message `index`. It shares one run and goes one course at a time, like `track()`.
  - It starts on field focus, only if the saved list is missing or over 24 hours old. One attempt per focus.
  - A saved list is searchable at once while it updates.
  - A failed course keeps its old items and is marked failed. The query is never saved.
- **Items:**
  - Extend `stateSchema` with `module`, `uservisible` and the sections. Check the section field names against a real capture.
  - Skip `label`.
  - No URL, or `uservisible: false`: link to the course page, where Moodle explains the restriction.
- **Matching:**
  - Normalise both sides: lowercase, drop niqqud and `' " ׳ ״`, turn other punctuation into spaces, map final letters (ם→מ).
  - Every query word must appear in name + section + course, as a substring. "מטלה" then finds "המטלה".
  - A word of 4+ letters starting with ה/ב/ל/מ/ו/כ/ש is also tried without that letter.
  - Number words match whole numbers only, so "1" doesn't match "2027".
  - Start at 2 characters.
- **Order:** מידע-נט screens (at most 3), then items with all words in the name, then the rest. Ties keep course and page order. Cap at 20 Moodle items, and say so.
- **Keyboard:** plain links, no combobox. Tab moves through them. Enter moves focus to the first result and never opens it, because opening can mark it done. Escape clears (native).

**Should:** include each course as a result of kind "קורס".

```jsx
<form role="search" class="card search" onSubmit={focusFirst}>
  <label for="q">{t('searchLabel')}</label>
  <input id="q" type="search" dir="auto" autocomplete="off" onFocus={load} … />
  <p role="status" class="muted">{/* loading, count, or none */}</p>
  {/* ErrorNotice, or NotChecked text="searchNotChecked" */}
  <ul>
    <li>
      <span class="label neutral">{kind}</span>{' '}
      <a href target="_blank" rel="noreferrer" dir="auto">{name}</a>
      <div class="muted"><bdi>{course}</bdi> · <bdi>{section}</bdi></div>
    </li>
  </ul>
  <p class="muted search-foot">{t('searchListFrom')} <bdi>{date}</bdi>
    <button type="button">{t('searchUpdate')}</button></p>
</form>
```
A מידע-נט row has the label "מידע-נט", a link to `YEDION_LOGIN`, and under it `{t('searchPath')} <bdi dir="rtl" lang="he">פניות ואישורים ← מסמכים - On-Line</bdi>`.

```css
.search label { display: block; margin-block-end: var(--s1); font-weight: 600; }
.search input { box-sizing: border-box; inline-size: 100%; min-block-size: 40px;
  padding: var(--s1) var(--s3); border: 1px solid var(--control);
  border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; }
.search [role='status'] { margin-block: var(--s2); }
.search [role='status']:empty { margin: 0; }
.search .notice { margin-block-end: var(--s2); }
.search-foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); margin-block: var(--s3) 0; }
```
**400px:** the same single column. Names wrap (`.card li` already does this) and the footer button wraps.

| State | Shown |
|---|---|
| Under 2 characters | Field only |
| First load | `searchLoading`; מידע-נט screens already work |
| Updating an old list | Results, plus "טוען…" on the footer button |
| Some courses failed | `NotChecked` above the results, also when there are none |
| Logged out or offline | `ErrorNotice`, with `saved` if a list exists; results stay |
| No list and failed | `ErrorNotice` + update button. Never "no results" |
| No results | `searchNone` |

**מידע-נט list (viewing screens only)**

| Screen | Extra words | Path |
|---|---|---|
| אישורים ומסמכים | אישור לימודים | פניות ואישורים ← מסמכים - On-Line |
| שעות קבלה מרצים | | כללי ← שעות קבלה מרצים |
| ציון ממוצע | ממוצע ציונים | ציונים ← ציון ממוצע |
| תוכנית בחינות והגשות | מועדי מבחנים | בחינות ← תוכנית בחינות והגשות |
| הצגת מחברות - בחינה | מחברת, ערעור, ציוני מבחנים | בחינות ← הצגת מחברות - בחינה |
| כרטסת כספית | שכר לימוד, תשלום | שכר לימוד ← כרטסת כספית |

All six paths are confirmed against the menu capture (2026-12-23). Also confirmed, so add them: ציונים ← רשימת ציונים and מערכת שעות ← רשימת מערכת שעות.

## 2. New grade alert

**Must**
- **When:** on the 30-minute alarm, after a successful refresh, if the last try was over 6 hours ago. Assignment and quiz calls only, one course at a time, no maximum-grade pages.
- **No repeats:** store `knownGrades: { baseUrl, triedAt, checkedAt, courses: { [courseId]: { [activityId]: grade } } }`.
  - `loadTracker` also writes its grades there, so anything the dashboard loaded is never announced.
  - Don't compare with `tracker` itself: a failed course is saved there with no activities, so every grade would look new.
  - The check must not touch `tracker` or `seen`; "What's new" keeps the grade until "Seen".
- **Silent start:** a course with no entry is recorded without an alert. Switching alerts on clears `knownGrades`, so old grades aren't announced.
- **Failures:** a failed course keeps its entry. Save a new grade only after `notifications.create` succeeds. A grade that disappears gives no alert.
- **Notification:** one per check, id `grades:<time>`. **Never show the grade.** Body: up to 3 lines of `activity · course`, each part through `isolate()`, then "and N more".
- **Click:** opens the dashboard. Handle `grades:` in `openReminder` before the Moodle branch.
- **Setting:** a second checkbox (`gradeAlerts`, on by default) under the reminder one, with the coverage hint in `aria-describedby`. Below it, the last full check. `checkedAt` changes only when every course succeeded; `triedAt` controls the schedule.

**Should:** clear an open `grades:` notification when the dashboard loads.

**Setting states:** never checked, last checked, off (hide the date, keep the hint).

**400px:** the settings page already wraps. No new CSS except `.toggle` spacing if the two rows touch.

## Texts

| Key | Hebrew | English |
|---|---|---|
| searchLabel | חיפוש בכל הקורסים ובמידע-נט | Search all courses and מידע-נט |
| searchLoading | טוען את רשימת הפריטים מהקורסים… | Loading the list of course items… |
| searchCount | תוצאות: | Results: |
| searchCapped | מוצגות 20 הראשונות. כדאי להוסיף מילה. | Showing the first 20. Try adding a word. |
| searchNone | לא נמצאו תוצאות. החיפוש הוא בשמות בלבד, לא בתוך הקבצים. | No results. Only names are searched, not what is inside files. |
| searchNotChecked | לא נבדק. ייתכן שחסרות תוצאות מהקורסים: | Not checked. Results may be missing from: |
| searchAllFailed | לא ניתן היה לטעון את רשימת הפריטים. כדאי לחפש ב-Moodle. | Could not load the list of items. Look in Moodle. |
| searchListFrom | הרשימה עודכנה: | List updated: |
| searchUpdate | עדכון הרשימה | Update list |
| searchPath | בתפריט של מידע-נט: | In the מידע-נט menu: |
| searchYedion | מידע-נט | מידע-נט |
| type_course | קורס | Course |
| type_resource | קובץ | File |
| type_folder | תיקייה | Folder |
| type_page | דף | Page |
| type_url | קישור | Link |
| type_forum | פורום | Forum |
| type_zoom | Zoom | Zoom |
| type_questionnaire (also `feedback`) | שאלון | Questionnaire |
| type_other | פעילות | Activity |
| settingsReminders (change) | תזכורות והתראות | Reminders and alerts |
| gradeAlertsLabel | התראה על ציון חדש ב-Moodle | Alert me about new grades in Moodle |
| gradeAlertsHint | רק למטלות ובחנים שהציון שלהם מוצג ב-Moodle. נבדק כמה פעמים ביום, כש-Chrome פתוח ויש חיבור ל-Moodle. ציונים במידע-נט ובלוחות ההודעות לא נבדקים. הציון עצמו לא מופיע בהתראה. | Only for assignments and quizzes whose grade is shown in Moodle. Checked a few times a day, while Chrome is open and you are logged in to Moodle. Grades in מידע-נט and in course posts are not checked. The alert does not show the grade itself. |
| gradeAlertsChecked | כל הקורסים נבדקו לאחרונה: | All courses last checked: |
| gradeAlertsNever | עדיין לא נבדקו כל הקורסים. | Not all courses have been checked yet. |
| gradeAlertOne | ציון חדש או מעודכן ב-Moodle | New or changed grade in Moodle |
| gradeAlertMany | ציונים חדשים או מעודכנים ב-Moodle: | New or changed grades in Moodle: |
| gradeAlertMore | ועוד | and more: |

Numbers follow the text ("תוצאות: 12", "ועוד 2"), which avoids plural forms. Reuse `type_assign`, `type_quiz`, `loading` and `openMoodle`.

## Keep
- "What's next" fully visible on opening: the empty search card must stay about 90px high.
- The amber "not checked" notices, the reminder switch as it is, and "Seen" as the only way to clear "What's new".

**Nice, not now:** "/" to focus the search (D6), Zoom recordings, a dean's office shortcut (its "ביצוע" submits a request).

**Skipped:** popup search, arrow-key navigation, fuzzy matching, quiet hours, a choice of check times.

**Risk:** a grade can be announced up to 6 hours late, or later if Chrome is closed or Moodle is logged out. The hint and the "last checked" line are what make that honest, so don't cut them.