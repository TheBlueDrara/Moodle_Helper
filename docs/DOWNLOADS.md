# Download class files: one ZIP, and folders too (0.35.0)

Asked by the user on 2026-12-25, after "the download and drag works": "i want to download multiple files as zipped up and not many single files, also if there is a directories i want to be able to download what is inside that directory", and a help page that is shorter and more visual, with real NotebookLM screenshots.

## Seen on the real site (2026-12-25)

- The nine courses have 94 files (`resource`) and 17 folders (`folder`). No folder has a completion setting.
- `/mod/folder/view.php?id=…` answers 200 and lists every file as a link: `/pluginfile.php/<context>/mod_folder/content/<revision>/<path in the folder>?forcedownload=1`. Names are percent-encoded. The four folders looked at hold one PDF and one XLSX each, without folders inside.
- Moodle sends no size beforehand.

## Plan (main session)

1. **Several files become one ZIP**, `Moodle Helper/<course>.zip`. That is the default. Chrome saves once, so a Chrome that asks where to save asks once.
2. **NotebookLM does not take a ZIP.** The second choice stays what works today: loose files in one folder, ready to drag. One choice in the panel, not saved.
3. **One single file** is saved as it is, never in a ZIP.
4. **Folders** can be ticked like files. What is inside is read only at the download. In the ZIP a folder stays a folder, with the folders inside it. As loose files: flat, `<folder> – <file>`, so that one drag takes everything.
5. **In a ZIP every type is allowed**, Excel too, and there is no limit of 200 MB for one file. The limits of NotebookLM hold only for loose files. The whole ZIP stays under 4 GB (the plain ZIP format), else the rest is reported as not downloaded.
6. **The ZIP** is written by our own small code: stored without compression (PDF, DOCX and PPTX are compressed already), names in UTF-8. No new library.
7. **A file that fails** is left out and named at the end; the ZIP holds the rest. "עצירה" saves nothing in ZIP mode. Two entries never get the same name.
8. Everything else stays as in [NOTEBOOK.md](NOTEBOOK.md): only `/pluginfile.php/` on Moodle's own origin, one at a time, paused when the login is gone.

## Design of the panel by `ux-expert`, 2026-12-25

Must, unless marked. What it does not mention stays as in 0.34.0.

### 1. Names
- Button and heading: `הורדת קבצים`. Accessible name adds `: <course>`.
- Delete the intro line. The help link moves to the NotebookLM choice (2).
- The help page and GIF frames 1 to 3 show the old name and no ZIP choice, so change them in the same version.

### 2. ZIP or loose files
Two radios (`fieldset`, `.nb-tick`), under the list and right above the notices and buttons. One line each, stacked at every width:
- Legend: `איך להוריד?`
- `קובץ ZIP אחד` (chosen)
- `קבצים נפרדים, לגרירה ל-NotebookLM`

Show them when two or more items or any folder are ticked. A single ticked **file** hides them and is saved as it is: any type, any size, no NotebookLM texts.

Only under the second radio, when chosen, one muted line: `רק PDF, Word, PowerPoint, טקסט, תמונות וקול, עד ‎200 MB לקובץ.` + link `איך מוסיפים לנוטבוק?`

### 3. Folders
- In their section like files; after the name, muted: `תיקייה`. No icon, no guessed number.
- Legend `מה להוריד?`. Select all: `בחירת הכול (12)`; a folder counts as one.
- Main button: `הורדת 3 קבצים`; with a folder among them `הורדת 3 פריטים`; alone `הורדת תיקייה אחת`. Nothing ticked: `צריך לבחור לפחות פריט אחד.`
- `אי אפשר להוריד מכאן` keeps links, text pages, locked, unknown and other. Remove `nbCant_folder`.

### 4. Texts to cut

| Text | Now |
|---|---|
| Limits | Loose files only, as in 2 |
| Rights | Loose files only: `מעלים רק מה שמותר, ולא משתפים את הנוטבוק.` |
| Over 50 | Loose files only. Count ticked files, not folders. **Should:** repeat in the result if more than 50 came down |
| Completion notice | Stays in both, shorter: `ההורדה עלולה לסמן 3 פריטים ב-Moodle כ"הושלם".` / `ההורדה עלולה לסמן פריט אחד ב-Moodle כ"הושלם".` |
| Permission | `Chrome יבקש אישור לנהל הורדות.` |

### 5. Progress
1. `קוראים את התיקייה <name>…` for all folders first, so the total is right from the start.
2. `מורידים 3 מתוך 14: <file>`
3. ZIP: `שומרים את קובץ ה-ZIP…`

**Should**, ZIP only: `צריך להשאיר את הדף פתוח. עצירה לא תשמור כלום.`

### 6. Result of a ZIP

| Case | Summary |
|---|---|
| All | `✓ קובץ ZIP עם 12 קבצים ירד למחשב.` / `✓ קובץ ZIP עם קובץ אחד ירד למחשב.` |
| Some missing, amber | `קובץ ה-ZIP ירד, אבל חסרים בו 2 פריטים.` / `קובץ ה-ZIP ירד, אבל חסר בו פריט אחד.` |
| Stopped, amber | `ההורדה נעצרה. לא נשמר כלום.` |
| Not saved, amber | `קובץ ה-ZIP לא נשמר: Chrome לא הצליח, או שחלון השמירה נסגר.` |
| Only empty folders, amber | `אין קבצים במה שנבחר. לא ירד כלום.` |

- Next line: `שם הקובץ: <name>.zip`, the real name from Chrome (it may add a number). Don't name the folder: the student may have saved elsewhere.
- Muted: `NotebookLM לא מקבל ZIP. צריך לחלץ אותו קודם, או להוריד כקבצים נפרדים.` No `פתיחת NotebookLM` button here.
- Buttons: `הצגת הקובץ` (primary); `ניסיון נוסף` when something can still work; `סגירה`. All in one row.
- `ניסיון נוסף` goes back to choosing with the same radio and only the affected items ticked. One failed file inside a folder ticks the whole folder.
- `לא ירדו (2)` stays open, as today. No `ירדו` fold for a ZIP.

**Both ways**
- A file inside a folder is named `<folder> – <file>`.
- Folder unreadable: `לא ניתן היה לקרוא את התיקייה.`
- ZIP full: `לא נכנס: קובץ ZIP מוגבל ל-‎4 GB.`
- Empty folders are not failures. Muted, after the summary: `תיקיות ריקות: <names>.`

A single file: `✓ הקובץ ירד למחשב.`, its name, `הצגת הקובץ`, `סגירה`.
Loose files: today's result, with `<folder> – <file>` names.

**Not checked:** I read the plan and most of the panel's code; no new pictures.

## Design of the help page by `help-expert`, 2026-12-25

For step 1 the label is the one of the panel: `קבצים נפרדים` (until 1.7.0 with "לגרירה ל-NotebookLM").

### 1. The page

**Must: four steps, each one picture and one short sentence.** Then one small "before you upload" card.

| Step | Picture | Source |
|---|---|---|
| 1 | Our panel: loose files chosen, download button marked | ours |
| 2 | Our result: "הצגת התיקייה" marked | ours |
| 3 | A notebook, "הוספת מקורות" marked | real NotebookLM |
| 4 | Folder beside the notebook, files dragged across | real, still picture + GIF |

**GIF (must):** delete today's six-frame GIF. Make one GIF for step 4 only, because only dragging is movement. Three frames, about 2 seconds each: before, dragging, files in the notebook. It is still until pressed, as today. The still picture is the dragging frame, so nobody has to play it.

**Layout (must)**
- **1440:** page up to 70rem wide, steps in a 2×2 grid. Step 1 is top right, step 2 to its left.
- **780:** one column, pictures up to 560 px, centred. Two columns would make the text in the pictures too small.
- **400:** one column, pictures at full card width (about 350 px).
- Number and sentence above the picture. Steps are an `<ol>`.
- Pictures stay light in dark mode, with today's border.
- **Nice:** a press on a picture opens it full size.

**What goes**

| Today | Decision |
|---|---|
| למה זה טוב, and the four questions | Delete. The reader has already decided. |
| שלב ראשון | Becomes pictures 1 and 2 |
| Note on save windows | Delete. **Confirm** that loose files do not open one window each when Chrome asks where to save; if they do, keep the note in the panel. |
| שלב שני | Becomes pictures 3 and 4 |
| "החלון הוא איור" | Delete once the real pictures are in |
| בלי גרירה | One line in step 4 |
| מה אפשר להוסיף | Only ZIP and Excel stay. The panel already gives types, 200 MB and 50 sources. |
| הקלטות | One line |
| חשוב לדעת | Three lines. "התוסף לא מתחבר" goes. |

### 2. Texts (about 76 words, without alt texts)

- Title: `מהקורס אל NotebookLM`
- Under it: `מתחילים ב"חומרי לימוד", בתוך הקורס.`
- **1.** `בוחרים "קבצים נפרדים" ומורידים`
  - Muted: `NotebookLM לא מקבל ZIP או Excel.`
- **2.** `לוחצים על "הצגת התיקייה"`
- **3.** `פותחים נוטבוק ב-NotebookLM ולוחצים "הוספת מקורות"` (NotebookLM is the link)
- **4.** `גוררים את הקבצים מהתיקייה לנוטבוק`
  - Button: `הפעלת ההדגמה` / `עצירת ההדגמה`
  - Muted: `בלי גרירה: "העלאת מקור", ובוחרים מהתיקייה Moodle Helper.`
- Card: `לפני שמעלים`
  - `התשובות יכולות להיות שגויות. בודקים במצגת.`
  - `מעלים רק מה שמותר ולא משתפים את הנוטבוק: הקבצים של המרצים, ובהקלטות נשמעים סטודנטים אחרים.`
  - `הקבצים נשמרים אצל Google.`
- Last line: `גם הקלטה מתאימה: "הקלטות", "הורדה", "רק קול".`

**Must:** "קבצים נפרדים" is my suggestion; docs/DOWNLOADS.md gives no label yet. Help and panel must use the same words.

Alt texts:
1. `בחלון ההורדה בוחרים "קבצים נפרדים" ולוחצים על כפתור ההורדה.`
2. `בסוף ההורדה לוחצים על "הצגת התיקייה".`
3. `בנוטבוק לוחצים על "הוספת מקורות".`
4. `מסמנים את הקבצים בתיקייה וגוררים אותם לחלון של NotebookLM שלידה.`

### 3. Real NotebookLM: three screenshots by the user

**Done 2026-12-26** with the user's three screenshots (English, dark), so not as listed below: step 3 is the Sources panel, step 4 the window that opens. The GIF is that window, the same with an arrow, and the file in the list with its name covered. The GIF stays because the user asked for one made from screenshots.

**We prepare first (must):** a folder `מבוא למדעי המחשב` with four small invented files, named as in today's GIF. No real course files.

**The user prepares:** NotebookLM in Hebrew, light mode, a new empty notebook named `מבוא למדעי המחשב`. Folder window on the right half of the screen, browser on the left half. Take each with Win+Shift+S, dragging a rectangle.

| Shot | On the screen | Rectangle |
|---|---|---|
| A | The empty notebook, "הוספת מקורות" visible, not pressed. Browser zoom 125%. | Only the sources area and the button, about 600 px wide |
| B | Both windows, four files selected, the notebook ready for the drop | Both windows, **below** the address bars |
| C | The same, after the drop, with the four files in the sources list | Same as B |

**Must not be visible:** account photo, name, e-mail, address bar, bookmarks, other tabs, the list of notebooks, other folders, notifications. Look at the top corner first: the photo is there.

**We add afterwards:** one red frame on "הוספת מקורות" in A. In the dragging frame, made from B: an arrow and a "4 קבצים" label. The user does not have to capture a drag in progress.

**Size:** A is saved about 1120 px wide and shown at up to 560. B and C are cropped to the same rectangle, 960 px wide for the GIF, under 1 MB. Raw files go in `private/`.

**Confirm with the user while taking them**
- When the drag worked, was the "הוספת מקורות" window open, or were the files dropped on the notebook itself? B must show the one that worked.
- Does a new notebook open that window by itself? Then A shows an existing notebook.
- Are the words exactly "הוספת מקורות" and "העלאת מקור"? If not, the page follows the screen.
- Does the site call itself NotebookLM or Gemini Notebook? If the new name shows, add it once in step 3.

Until the shots exist, keep a drawing marked `איור` in steps 3 and 4. Never present it as real.

### 4. Our own pictures: two

Take them with the invented courses, light mode, in a **400 px wide window at double resolution**, so that the text stays readable on a phone-width page.

1. **Panel:** two ticked files, the ZIP or loose files choice with loose files selected, and the download button. Red frame on the button only; the selected choice shows itself. Crop out the limits text.
2. **Result:** the line "✓ 4 קבצים ירדו למחשב." and the buttons. Red frame on "הצגת התיקייה". It must come from a loose files download, not a ZIP.

Both the same size, with the same frame colour and thickness as A. **Should:** retake them whenever those buttons change.

### 5. Check with one student

Choose someone who has not used NotebookLM. Give them the extension and one sentence: "Get three files from this course into NotebookLM." Then stay silent.

- **Works:** files in the notebook within 5 minutes, no question to you, no ZIP chosen.
- **Note:** where they stop, what they press wrongly, whether they play the GIF.
- **Then ask, with the page closed:** "Can you share this notebook with friends?" and "Can you trust the answers?" Both should get a "no" or "check first".
- Two stops at the same step: change that picture, do not add text.

### Order

- **Must:** four steps, new texts, the three real shots with nothing personal, the same label in panel and help.
- **Should:** the step 4 GIF, the student check.
- **Nice:** full-size pictures on a press.

**Skipped:** example questions, a fold with more details, dark versions of the pictures. **Risk:** Google can change its screens at any time, so the captions must still work without the pictures.

## Changed after the designs

- The tip about Chrome's save windows stays, in the panel while loose files are being downloaded: a Chrome that asks where to save does open a window per file.
- After `ux-expert` saw the pictures: a stopped or unsaved ZIP shows only its summary and buttons; names that end in a digit get an invisible mark on the screen (never in the file's name); `· תיקייה`; the limits line is indented under its choice.
- After `help-expert` saw the built page: the opening line names the button, the pictures are shorter (612:540), and the drawn folder has the course name of picture 2.
- The user saw the page and asked to remove the card "לפני שמעלים" and the line about recordings; "the rest is perfect". The panel still says what may be uploaded. Don't bring them back.

## Every file, also as separate files (1.7.0)

User, 2026-12-26: "if I want to install and download the files one by one or zip, even if notebook LM does not accept XLSX files, I still want it to able to download these files and just add a note that notebook does not accept those."

- One ZIP already took every type. Separate files skipped what NotebookLM does not take, by type or over 200 MB. Now both save everything, and such a file is marked in the result.
- The real ending is known only when Moodle answers, so the mark comes after the download, not while choosing.

### Screen (`ux-expert`, 2026-12-26)

- **Choosing:** `nbLoose` is `קבצים נפרדים`; `nbKinds` is `כל מה שסומן יורד. NotebookLM מקבל רק PDF, Word, PowerPoint, טקסט, תמונות וקול, עד ‎200 MB לקובץ.` No mark on single files.
- **Result of separate files:** such files count as downloaded, and the summary stays `✓ 12 קבצים ירדו למחשב.` Before `לא ירדו`, an open list with a plain bold heading, no warning colour: `ירדו, אבל NotebookLM לא מקבל אותם (2)`, for one `ירד, אבל NotebookLM לא מקבל אותו (1)`. The reason under each name: `קובץ XLSX`, `סוג לא ידוע` or `גדול מ-‎200 MB`.
- The closed list then holds only the accepted ones, as `מתאימים ל-NotebookLM (10)`; with none left out it stays `ירדו`. The notice about 50 sources counts accepted files only.
- **None accepted:** no NotebookLM lines, button, help link or closed list. The place and `הצגת התיקייה` stay.
- **Same folder**, no subfolder: the list names what not to drag.
- **ZIP:** `nbNoZip` ends with `קובצי Excel לא יתקבלו גם אחרי החילוץ.` A single file gets no note.
