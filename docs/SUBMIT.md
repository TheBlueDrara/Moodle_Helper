# Hand in homework from the extension

Asked by the user on 2026-12-25, 10:06: "add a feature that I can send a task by uploading it via the extension, near where I can upload it".

## Rules from the start

- Only after the student's own press, for the file and the task that are on the screen. Never in the background, never repeated by itself.
- Never say "הוגש" because the extension sent something: only after Moodle's own page says so.
- Nothing that is already handed in is replaced or removed without showing it first and asking.
- The file goes to Moodle only. It is not saved in the extension.
- Claude never hands in anything on the real site. The first real one is the user's.

## Seen on the real site (2026-12-25, 10:09: two open tasks and their empty forms, nothing filled or saved)

- The task page has a GET form `action=editsubmission` with the button "הוספת הגשה". Opening the form hands in nothing. In both tasks, viewing did not mark them as done.
- **Not every task takes a file.** One had only a text field (`onlinetext_editor`), the other only a file field. The saved homework list does not say which, so it is known only after reading the form.
- The form (`POST /mod/assign/view.php`, `action=savesubmission`): `lastmodified`, `id`, `userid`, `sesskey`, `_qf__mod_assign_submission_form=1`, `mform_isexpanded_id_submissionheader=1`, `files_filemanager` (the number of a private draft area), `submitbutton`.
- The file field's settings are JSON in the page (`M.form_filemanager.init`): `itemid`, `maxbytes` (100 MB there), `areamaxbytes`, `maxfiles` (1 there), `accepted_types` (groups), `filepicker.accepted_types` (endings), `list` (files already in it), `client_id`, `context.id`, `author`, `defaultlicense`, `filepicker.repositories` (the one of type `upload` has the `id` needed).
- `form.action` is no address there: a field named `action` hides it. Read the attribute.

**A task that was handed in earlier (2026-12-25, 10:41, looked at only):** the state is a class on the cell, the same in every language: `td.submissionstatussubmitted`
(from Moodle's own code, not seen here: `submissionstatusdraft`, `submissionstatusnew`, `submissionstatusreopened`). The file is a link in `.fileuploadsubmission` to
`/pluginfile.php/<context>/assignsubmission_file/submission_files/<submission>/<name>`. The word "הוגש" needs both: the class and the file's link. That page had no edit form any more.

**A task that is not handed in (2026-12-25, 11:16, looked at only):** the status table is in `.submissionsummarytable`, its state cell has no state class, the button is "הוספת הגשה" in a GET form, and the page has `page-mod-assign-view` and `cmid-<id>`. This is what `judgeView` expects.

## The AI question and the name (user, 2026-12-25): open

The user says that handing in a file also asks whether AI was used (their answer: no) and needs their name in a field.

- **Not found yet (11:21, looked at only, nothing filled or saved):** the forms of 57715 (one file) and 21019 (typed text) have no such question and no name field, nor do the rows of a handed-in task (20710). It may come after "שמירת שינויים", or in another task. The user is asked where they see it.
- **Until then:** a form with a field that the extension does not know leads to Moodle, as planned. Nothing is guessed.
- **Proposal:** the panel shows Moodle's own question, and the student chooses the answer at each hand-in, with nothing chosen beforehand: it is their own declaration. The name is filled in and can be changed.

## How it works

1. The button beside an open task reads its page and form, only then.
2. The student chooses a file. Name, size and ending are checked against the form's own limits.
3. A second press, which names the task, the course and the file, sends: the file goes to the draft area (`/repository/repository_ajax.php?action=upload`), then the form is saved with exactly the hidden fields that Moodle gave.
4. The task page is read again. Only what Moodle shows there is reported: handed in, with the file's name; saved as a draft that still needs "הגשת המטלה" in Moodle; or not known, with a link.

A failure in step 3 before the form is saved leaves only a private draft that Moodle removes by itself. After the form was sent and no answer came: never send again, read the page and say what it shows.

Since 1.5.0 the college's AI declaration and originality tick are filled in the panel and sent before the save: [DECLARATION.md](DECLARATION.md).

## First version: only the simple case

One new submission with files. In every other case the button leads to Moodle and says why:

- the task takes typed text (alone or with a file), or has a time limit or a group submission (since 1.1.0 a statement and simple questions are answered in the panel, [MVP-REST.md](MVP-REST.md));
- something is already handed in or in the draft: replacing it is done in Moodle;
- the form has a required field, or anything else that the extension does not know.

Late but still open: allowed, and said clearly before sending.

## Access

No new permission: the college's Moodle only. Only in the dashboard: a popup closes when the file window opens.

## Tests

The mock Moodle gets the page, the form, the upload and the save. One press sends once, a double press too; every unknown form leads to Moodle; a lost answer is never sent again; "הוגש" only from Moodle's page; too big, wrong ending, empty file, name in Hebrew and with quotes; logged out in the middle; the deadline passes between choosing and sending.
On the real site: everything up to the last press. The first real submission is the user's.

## Handing in homework (0.30.0): design by `ux-expert`, 2026-12-25

From the plan and code only; no pictures exist yet. **Must** = the rules that keep a wrong or false hand-in from happening. The rest is "should" unless marked "nice".

### 1. The button
- `הגשה`, ordinary small button, in the third column after the time left (as `עריכה` in own tasks, class `own-end`). `aria-label`: `הגשה: <task>`, `aria-expanded`. The word promises no upload.
- Only on Moodle assignments (`module === 'assign'`) in `late` and `open`. Never on own tasks (must), quizzes, `closed`, `submitted` or `other`.
- A closed card and the top card show nothing about it.

### 2. The panel
Opens in the row's `under`, as a `.panelbox`. One at a time. Another row's button replaces it while no file is chosen; otherwise the focus goes to the open panel.

1. **Reading:** `קוראים את טופס ההגשה מ-Moodle…` and `ביטול`.
2. **Choosing:** title `הגשת קובץ: עדיין לא הוגש`, then the file field, and under it quietly the limits: `קובץ אחד, עד 100 MB.`
   - Up to 8 endings: `סוגים: PDF, DOCX, ZIP`. More: a fold, `סוגי הקבצים המותרים (70)`, with the list left to right. No restriction: nothing.
   - The task takes several files: `מכאן אפשר להגיש קובץ אחד. כמה קבצים מגישים ב-Moodle.` with the link.
3. **Chosen:** the same field shows `דוח.docx`, and quietly `2.4 MB · נשמר לאחרונה: היום, 14:05`. That time helps to notice an old version. The button in it becomes `החלפת הקובץ`.

**Field:** a dashed box holding the button `בחירת קובץ` and `או גרירה לכאן` (hidden up to 48rem). The real file input covers the box, invisible, so choosing, dropping and the keyboard need no code of their own. `accept` gets the endings, but check them again: a dropped file ignores `accept`.

```css
.panelbox .drop { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
  padding: 12px; border: 1px dashed var(--control); border-radius: 6px; background: var(--bg); overflow-wrap: anywhere; }
.drop input { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; margin: 0; opacity: 0; cursor: pointer; }
.drop:hover { border-color: var(--text); }
.drop:focus-within { outline: 3px solid var(--text); outline-offset: 2px; }
.drop:has([aria-invalid='true']) { border: 2px solid var(--bad); }
.hand-in progress { inline-size: 100%; accent-color: var(--ink); }
```

At 400 px everything is one column and the buttons wrap (`.ask-acts`).

### 3. The sending step (must)
Only after a valid file, under the field:

> **הקובץ יוגש למטלה "מטלה 8" בקורס מבוא לניהול.**
> שינוי אחרי ההגשה נעשה ב-Moodle, אם המטלה מאפשרת.
> [`הגשת הקובץ`] (primary) [`ביטול`]

- Before a valid file there is no `הגשת הקובץ`, not even a disabled one. The task's name comes from the page that was read; if its id or name isn't the row's, stop and lead to Moodle.
- **Late but open:** amber, from the moment the panel opens: `המועד עבר: יום ד׳, 23 בדצמ׳ 08:59. ב-Moodle עדיין אפשר להגיש, אבל ההגשה תהיה באיחור.`
- **At the press, the page and form are read again first.** If it became late meanwhile, stop, show that notice and wait for a new press. If anything else changed, use the case below that fits.
- The second click of a double click is ignored. Enter sends only on the button itself. Escape closes the panel only while no file is chosen.

### 4. While it runs
| Step | Text | Cancel |
| --- | --- | --- |
| Reading again | `בודקים שוב את המטלה…` | `ביטול` |
| Uploading | `<progress>` and `מעלים את הקובץ: 34% (34 מתוך 100 MB). עדיין לא הוגש.` | `ביטול` |
| Saving the form | `מגישים את הקובץ. את השלב הזה אי אפשר לבטל.` | none |
| Reading the result | `בודקים ב-Moodle אם הקובץ הוגש…` | none |

- Under it: `צריך להשאיר את הדף פתוח.` The title is `הגשת קובץ`, without "עדיין לא הוגש", from the saving step on.
- Leaving the page: the browser's own question (`beforeunload`) in all four steps, not before. Changing tabs in the dashboard or closing the card stops nothing.

### 5. Results
Every error before the saving step says that nothing was handed in, and keeps the chosen file. `קישור` = `פתיחת המטלה ב-Moodle`, in a new tab.

| Result | Text | Then |
| --- | --- | --- |
| Moodle shows it as handed in | `✓ הוגש לפי Moodle: דוח.docx` (the name Moodle shows) | קישור, `סגירה` |
| Draft (amber) | `הקובץ נשמר כטיוטה ועדיין לא הוגש. צריך לפתוח את המטלה ב-Moodle וללחוץ על "הגשת המטלה".` | קישור as primary |
| Not known (amber) | `לא ידוע אם הקובץ הוגש. צריך לבדוק ב-Moodle לפני שמגישים שוב.` | קישור, `בדיקה חוזרת` (only reads) |
| Upload refused | `Moodle לא קיבל את הקובץ. לא הוגש כלום.` and `התשובה של Moodle:` with its text | `ניסיון נוסף`, קישור |
| Upload cut off | `ההעלאה נקטעה. לא הוגש כלום.` | `ניסיון נוסף` |
| Cancelled | `ההעלאה בוטלה. לא הוגש כלום.` | back to the chosen file |
| Logged out before saving | `צריך להתחבר ל-Moodle ואז ללחוץ על "המשך". לא הוגש כלום, והקובץ עדיין נבחר כאן.` | `פתיחת Moodle והתחברות`, `המשך` |
| Closed meanwhile | `ההגשה למטלה הזו נסגרה. לא הוגש כלום.` | קישור |
| Too big | `הקובץ גדול מדי: 132 MB. אפשר עד 100 MB.` | under the field |
| Wrong ending | `המטלה לא מקבלת קבצים מסוג .pages.` | under the field |
| No ending, when there is a list | `לשם הקובץ אין סיומת, והמטלה מקבלת רק סוגים מסוימים.` | under the field |
| Empty | `הקובץ ריק. צריך לבחור קובץ אחר.` | under the field |
| Can't be read (moved, a folder) | `לא ניתן לקרוא את הקובץ. צריך לבחור אותו שוב.` | under the field |

- **After the form was sent, every doubt is "not known" (must):** no answer, logged out, an unexpected page, handed in but without a file name, or the form coming back with an error. None of these gets `ניסיון נוסף`.
- `ניסיון נוסף` and `המשך` only go back to step 3. Sending always needs a new press on `הגשת הקובץ`.
- Sizes: one decimal, the file's rounded up, so that "100 MB, up to 100 MB" is never an error text.

### 6. Cases that lead to Moodle
Amber notice, one reason, then the link as a button, and `סגירה`:

| Case | Text |
| --- | --- |
| Typed text only | `במטלה הזו כותבים טקסט, בלי קובץ. מגישים אותה ב-Moodle.` |
| Text and a file | `במטלה הזו יש גם טקסט וגם קובץ. מגישים אותה ב-Moodle.` |
| Statement to accept | `לפני ההגשה צריך לאשר הצהרה. מגישים את המטלה ב-Moodle.` |
| Time limit | `למטלה הזו יש זמן מוגבל. מתחילים ומגישים אותה ב-Moodle.` |
| Group | `זו הגשה קבוצתית. מגישים אותה ב-Moodle.` |
| Already handed in | `כבר יש הגשה למטלה הזו. שינוי או החלפה עושים ב-Moodle.` |
| A draft exists | `כבר יש טיוטה למטלה הזו. ממשיכים אותה ב-Moodle.` |
| No way to hand in now | `ב-Moodle אין כרגע אפשרות להגיש את המטלה הזו.` |
| Anything unknown | `את המטלה הזו אי אפשר להגיש מכאן. מגישים אותה ב-Moodle.` |
| Page not loaded | `לא ניתן היה לקרוא את המטלה.` with `ניסיון נוסף` |

### 7. The row afterwards
- **Handed in:** the row stays where it is until the tab is left, as a ticked own task does. Instead of the time left and the button: `<span class="pill ok">✓ הוגש</span>`. Then it is under "הוגשו ומחכות לציון". A quiet refresh of the homework runs at once, so the icon number, the top card and the reminder stop counting it.
- **Draft:** the row stays open with `pill warn` `טיוטה, עוד לא הוגש`. **Not known:** `pill warn` `לא ידוע אם הוגש`. Neither shows the `הגשה` button until a refresh says more. Late work with one of these still counts as late.
- The row with an open panel is always shown, whatever the days filter says, or the result would be missed.

**Focus and screen reader**
| When | Focus |
| --- | --- |
| Form read | the title, only if the focus is still on the pressed button |
| File chosen | stays on the field; the status says `נבחר: דוח.docx` |
| Wrong file | stays on the field, with `aria-invalid` and the error as its description |
| Pressed `הגשת הקובץ` | the progress line (`tabIndex=-1`), since the button is gone |
| Any result | the result line |
| `ביטול` or `סגירה` | the row's `הגשה` button, or the task's link when the button is gone |

Only short lines are in `role="status"`: each step's start and the result. The percentage is not spoken again and again; `<progress>` carries it.

### Corrections to the plan
1. **Must: read the page and form again at the press,** and upload into that new draft area. The first reading may be an hour old, and the task may meanwhile be closed or handed in from another tab.
2. **Must: one lock for all dashboard tabs** (`navigator.locks`), from the press to the result, or two tabs could send the same task twice.
3. **Must: "not known" also covers a refused save.** Only the page read afterwards decides what happened.
4. **Must: if Moodle refuses the upload because it comes from an extension, stop there.** As with the recordings, no header that pretends to be Moodle's page. This can't be proven by the mock, so it stays open until the first real upload.
5. "One new submission with files" is one file in this version, also when the task allows more.
6. Progress needs `XMLHttpRequest`; `fetch` reports none for an upload. It runs in the dashboard page, not in the background.
7. The panel's state lives in a hook in `Tasks`, like `useOwnTasks`, so a refresh doesn't lose the file.
8. "Moodle deletes the draft by itself" is not said on the screen: the student needs only "לא הוגש כלום".
9. The README and the store text must say that the extension can hand in a file, only after a press.

**Nice:** while the panel is open, stop a file dropped beside the box from opening in the browser.

**Pictures:** the row with the button, late and open, with a long name; the panel empty, with the fold open, with a file, late; each field error; uploading; saving; every result; three of the cases that lead to Moodle; the row after each result. Light and dark, 1440, 780 and 400.

**To check on the real site, look only:** the exact words of Moodle's button for a draft, and how its page shows a handed-in file. The first real hand-in is the user's, best on a task where a replacement is still possible.
