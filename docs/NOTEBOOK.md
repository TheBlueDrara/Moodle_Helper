# Send class files to NotebookLM (0.34.0)

Asked by the user on 2026-12-25: after downloading a video, pass it to a chosen notebook in their NotebookLM, "so we can pass all the classes sources straight to NotebookLM".

## What Google allows (read in its documentation, 2026-12-25)

NotebookLM is now called Gemini Notebook. It has an official [API](https://developers.google.com/notebook/docs), in public preview and free for now; it may still change.

- **Personal Google accounts only.** A college (Workspace) account is refused. The user must have opened NotebookLM once.
- It can list and create notebooks, and [upload files](https://developers.google.com/notebook/docs/sources): PDF, DOCX, PPTX, text, images and any sound. Up to 200 MiB and 500,000 words each.
- **MP4 video is not in the list of upload types** (only 3GPP video), so a lesson would go in as sound. Hebrew sound is [supported](https://support.google.com/notebooklm/answer/16215270?hl=en) in the app. XLSX is not in the list either.
- [Limits](https://developers.google.com/notebook/docs/rate-limits): 20 uploads a minute; on the free plan 50 sources in a notebook and 100 notebooks. Deleting through the API is not possible yet.
- [Sign-in](https://developers.google.com/notebook/docs/authentication) with OAuth, not a key: the user creates a project in Google Cloud and a client ID for this extension. The permission covers **all** their notebooks: see, edit, create and delete.

## Decided (user, 2026-12-25: "yes, build it for class files")

**In 0.34.0:** in חומרי לימוד, a button in a course's card: choose files, choose a notebook (or a new one with the course's name), send. Only on a press, with a list of what was sent and what was not.

**Not in it:** recordings. Later, as sound, and only if the college allows downloads ([VIDEO.md](VIDEO.md)). No sending by itself in the background, no updating or deleting in the notebook, no chat with it.

## Sign-in

- **`chrome.identity.launchWebAuthFlow`, with Google's account chooser** (`prompt=select_account`), a client ID of the type "Web application" and the address `https://<extension ID>.chromiumapp.org/`. The one permission is `https://www.googleapis.com/auth/notebook`.
- **Not `getAuthToken`:** by [Chrome's documentation](https://developer.chrome.com/docs/extensions/reference/api/identity) it takes the account Chrome is synced with, or the first Google account. That may be the college's, which Google refuses here.
- The answer is an access token for about an hour, without a refresh token and without a client secret. It lives in `storage.session` at most, is never logged, and `state` is checked. After an hour: ask again quietly, and only then with a window. Google calls this flow legacy; look again at what it recommends before building.
- The address holds the extension's ID, which comes from the folder it is loaded from. **Don't add a `key` to the manifest:** the ID would change and the user's saved data would be gone. For another ID (the store, another folder) add its address in the Google project.
- While the Google project is in "Testing", Google shows a warning, allows up to 100 named users, and asks for consent again after 7 days ([source](https://support.google.com/cloud/answer/15549945)). Fine for one user; for the store it needs Google's review.

## Before building

- [x] The user's yes (2026-12-25).
- [ ] The Google Cloud project, made by the user, with step by step help. Only the client ID goes into the extension; it is not a secret.
- [ ] New access: `identity` and `https://notebook.googleapis.com/*`, asked for only when the feature is switched on. It changes the promise "talks only to Moodle and מידע-נט" in the README, the settings and the store texts ([STORE.md](STORE.md)).
- [ ] Rights: the files are the lecturers' work, and recordings hold other students' voices. Google asks not to upload what one has no rights to. Ask the college together with the question about downloads.
- [ ] Never sent: messages, grade posts, grades, test files, personal data.
- [ ] Not sent twice: remember which file went to which notebook.
- [ ] Check in Google's rules: how long a sign-in lasts while the project is only for testing, and whether other users would need Google's review of the app.
- [ ] Try one invented file by hand before writing the feature: does a Hebrew file and Hebrew sound come in well?
- [x] **Does reading a file mark it as done in Moodle?** Almost never here (read from the nine real courses, 2026-12-25): only 1 of 94 files has a completion setting. The sign is `completionstate` in `core_courseformat_get_state`, which only such items have. **Not `istrackeduser`:** it was true for all 94, so it says something about the student and not about the file. Whether that one file is marked by viewing or by hand was not checked.
- [ ] Which of the listed files can be sent: only files of an accepted type. Links, text pages, folders and Excel files are shown as not possible, with the reason. The type is known only from the file itself.
- [x] `identity` can be an optional permission: it is not on Chrome's list of exceptions (read 2026-12-25). Still to try in a browser.

## The Google project: steps for the user

From Google's own pages (read 2026-12-25; not clicked through by us). With the personal Google account, not the college's:

1. Open NotebookLM once.
2. [console.cloud.google.com](https://console.cloud.google.com): create a project, for example "Moodle Helper".
3. "APIs & Services", "Library": search for **Gemini Notebook API** and press "Enable".
4. "Google Auth Platform", "Get started": app name "Moodle Helper", the same address as support and contact, audience **External**. Then "Audience", "Test users": add the same address.
5. "Data Access", "Add or remove scopes": `https://www.googleapis.com/auth/notebook`.
6. "Clients", "Create client", type **Web application**. Under "Authorized redirect URIs": `https://<ID>.chromiumapp.org/`, with the ID shown at the extension in `chrome://extensions` of the user's own Chrome (it can differ from the one in our test window).
7. Give us only the **client ID** (ends in `.apps.googleusercontent.com`). The client secret is not needed: never paste it.

## Answers to the design's open points (main session, 2026-12-25, 10:58)

- Point 7: yes, the API lists a notebook's sources (`ListSources`), with their names and state. Use it for "already sent" and "full", by the name we gave the file; no record of our own, unless names turn out not to be enough.
- Point 4: right, `getAuthToken` would not let the student choose. See "Sign-in".
- Point 5: an upload returns a source with a state: `PROCESSING`, `ACTIVE` or `FAILED`. "נוסף" only for `ACTIVE`; ask again a few times, then "still being processed".

## Build plan (main session, 2026-12-25). Where it differs from the design below, this wins

Built against a pretend Google first; the real client ID comes later.

**Google's API, exactly** (read 2026-12-25). Base `https://notebook.googleapis.com`, `Authorization: Bearer <token>`, no `x-goog-user-project` (that is only for gcloud tokens).
- `GET /v1/notebooks?pageSize=100&pageToken=…&filter=notebook.is_owner = true` (encoded) → `{notebooks?: [{name: "notebooks/<uuid>", displayName?, createTime}], nextPageToken?}`.
- `POST /v1/notebooks` with `{"display_name": "…"}` (up to 500 characters) → the notebook.
- `GET /v1/notebooks/<uuid>/sources?pageSize=100&pageToken=…` → `{sources?: [{name, displayName?, mimeType, state, createTime, error?}], nextPageToken?}`. State: `PROCESSING`, `ACTIVE`, `FAILED`, `DELETING`.
- `POST /upload/v1/notebooks/<uuid>/sources:upload?uploadType=multipart`, `Content-Type: multipart/related; boundary=…`: a JSON part `{"source": {"displayName": "…"}}`, then the file with its own `Content-Type` → `{source: {…, state: "PROCESSING"}}`. Up to 209,715,200 bytes.
- Errors: `{error: {code, message, status, details?}}`. 401 expired; 403 with `WORKSPACE_ACCOUNT_NOT_SUPPORTED` somewhere in the body: a college account; 404 `Account not found for user.`: NotebookLM never opened; 400: file refused; 429 with a detail that has `retryDelay: "3s"`: wait that long and start the upload again.
- Accepted types: PDF, DOCX, PPTX, ODT, EPUB, RTF (`application/rtf`, `text/rtf`), CSV, plain text, Markdown, `audio/*`, `application/x-ogg`, `video/3gpp`, `video/3gpp2`, and images (avif, bmp, gif, heic, heif, jp2, jpeg, png, tiff, vnd.microsoft.icon, webp, x-icon).

**Client ID:** one constant in the code. It is empty in the normal build, and then **nothing of this feature is shown**. The `e2e` build has an invented one.

**Decisions**
1. **Already sent** comes only from the notebook's own list, by name. Nothing about files is saved, so there is no "earlier upload with no clear answer" text. Saved in `storage.local`: `notebook: {last: {<courseId>: "notebooks/<uuid>"}}`; that it exists means "connected". A source that is `FAILED` or `DELETING` does not count as sent.
2. **The name at Google:** the file's name in Moodle; when two files of the course have the same name, `<section> – <name>`.
3. **"נוסף"** only for `ACTIVE`. After the last upload read the notebook's list every few seconds, up to 2 minutes, with `בודקים שהקבצים נקלטו…`. `FAILED`: `Google לא קיבלה את הקובץ.`
4. **An upload without a clear answer** (network, 5xx): read the list once. The name is there and was not before: it arrived. Otherwise "unknown". Never upload the same file again by itself.
5. **Full notebook:** Google does not document its error. Call it full only when an upload is refused with 429 without `retryDelay`, or 400 `FAILED_PRECONDITION`, and the notebook has at least 50 sources.
6. **Waiting for Google (429):** `Google מבקשת להמתין. ממשיכים לבד בעוד זמן קצר.` "עצירה" works at once there. At most 5 waits for one file, then "Google refused".
7. **Links** go to `https://notebook.google.com/` with `פתיחת NotebookLM`, also after sending: the address of one notebook is not documented.
8. **Disconnect:** forget the token and `notebook`, give back the two permissions, and tell Google's `https://oauth2.googleapis.com/revoke` (POST, `mode: 'no-cors'`) when there is a live token. Its answer cannot be read without one more permission, so never say that it worked. Text before: `הניתוק מוחק מהתוסף את החיבור. המחברות והקבצים נשארים ב-Google, ושם מוחקים אותם.` After, always: `התוסף נותק. את ההרשאה עצמה אפשר לבטל בחשבון Google.` with a link to `https://myaccount.google.com/connections`.
9. **Sign-in window:** `prompt=select_account`, only from a press. Quietly: `interactive: false` with `prompt=none`. Check `state`, and that `scope` in the answer holds the notebook permission (Google lets people untick it). The access is checked by listing the notebooks.
10. **Reading a file from Moodle:** follow redirects. It is a file only when the final address is on Moodle's own origin and its path starts with `/pluginfile.php/`. Anything else, or a failed request: ask `/my/` whether the login is still there; no login means "paused".

## Design by `ux-expert`, 2026-12-25

**Verdict: good to build, once these are checked.** The first three can change the design:
1. The Google sign-in route.
2. Whether reading a file marks it as done in Moodle.
3. What Google returns after an upload. "נוסף" depends on it.
4. The other checks under "Corrections to the plan".

**The shape:** one button in the open course card opens one panel. The panel changes in place: connect (first time only), choose, sending, result. There is no new tab, no window, and no button on each file row.

**The name:** use `NotebookLM` everywhere, because that is what the student calls it. Say the new name once, in the connect step.

### 1. The button (must)
- It is the first line inside the open card in חומרי לימוד, under `פתיחת הקורס ב-Moodle` and above `נוספו או עודכנו לאחרונה`. It is a normal button, not `primary`: `שליחה ל-NotebookLM`
- Accessible name: `שליחה ל-NotebookLM: <course>`. Add `aria-expanded`.
- Show it only when the course has at least one `resource` file that isn't hidden. Never show it when `courseGone`.
- The panel is a `.panelbox` right under it. Only one panel is open at a time. While files are being sent, pressing the button in another card moves the focus to the running panel, as in `HandIn.tsx`.

### 2. First time: connect (must)
Heading: `חיבור ל-NotebookLM`

> מכאן אפשר לשלוח קבצים של הקורס למחברת שלך ב-NotebookLM (השם החדש: Gemini Notebook).

A list, one point per line:
- `Google תיתן לתוסף הרשאה לראות, לערוך, ליצור ולמחוק את כל המחברות בחשבון.`
- `התוסף ישתמש בה רק כדי להציג את שמות המחברות, ליצור מחברת ולהוסיף אליה קבצים.`
- `הקבצים שבוחרים יוצאים מהדפדפן ונשמרים אצל Google.`
- `צריך חשבון Google פרטי, לא של המכללה, שכבר פתחו בו את NotebookLM.`

Muted, only while the Google project is in testing: `Google תציג אזהרה שהאפליקציה לא נבדקה, ותבקש אישור מחדש בערך פעם בשבוע.`

Buttons: `חיבור לחשבון Google` (primary), `ביטול`.

| What happened | Text | Button |
|---|---|---|
| Refused or closed | `החיבור לא הושלם. לא נשלח כלום.` | `ניסיון נוסף` |
| College account | `Google לא מאפשרת את זה בחשבון הזה. צריך חשבון Google פרטי, לא של המכללה.` | `ניסיון נוסף` |
| NotebookLM never opened | `צריך לפתוח פעם אחת את NotebookLM בחשבון הזה, ואז לנסות שוב.` | link `פתיחת NotebookLM`, `ניסיון נוסף` |

Ask for Chrome's permission directly in the click, before any `await`, or Chrome refuses the request.

### 3. Choosing (must)
Heading: `שליחה ל-NotebookLM`

**a. Notebook.** Label `מחברת`, a `<select>`.
- The first option is `מחברת חדשה: <course>`, then the existing ones by name.
- Chosen at the start: the notebook last used for this course, else one with exactly the course's name, else the new one.
- Create a new notebook only when the first file is ready to upload, so a failure leaves no empty notebook.
- Loading: `טוענים את רשימת המחברות…`
- Failed: `לא ניתן היה לקרוא את רשימת המחברות. לא נשלח כלום.` + `ניסיון נוסף`. Don't offer a new notebook then; it could be a duplicate.

**b. Files.** A `fieldset` with the legend `קבצים`.
- First line, a checkbox: `בחירת כל הקבצים (12)`. If some were already sent: `בחירת כל הקבצים שעוד לא נשלחו (9)`.
- Then one checkbox per file, under the course's own section names (many files are just called "מצגת 1").
- Starred files have `★` before the name (`aria-hidden`, plus the hidden text `בערכת הלימוד`). **They are ticked at the start.** With no stars, nothing is ticked. This covers all, starred and single files without more buttons.
- Hidden files are not listed.
- Already in the chosen notebook, muted under the name: `נשלח למחברת הזו ב-24 בדצמ׳`. It isn't ticked but can be, because the student may have deleted it there or the lecturer replaced it. Work this out again when the notebook changes.
- An earlier upload with no clear answer: `לא ידוע אם נשלח. כדאי לבדוק במחברת.` Not ticked.

**c. What can't be sent.** A closed `<details>` under the list: `אי אפשר לשלוח מכאן (4)`. One line each, the name and then the reason:

| Item | Reason |
|---|---|
| `url` | `קישור, לא קובץ` |
| `page` | `דף טקסט ב-Moodle, לא קובץ` |
| `folder` | `תיקייה, לא קובץ` |
| Locked (its address is the course page) | `נעול ב-Moodle` |
| No type known yet | `הסוג לא ידוע. כדאי ללחוץ על "עדכון הרשימה".` |
| Anything else | `לא קובץ` |

Excel, video and big files **can't be listed here**: their type and size are known only after reading them. Say so once, muted: `אפשר לשלוח PDF, Word, PowerPoint, טקסט, תמונות וקול, עד 200 MB לקובץ. קובץ מסוג אחר יופיע בסוף כקובץ שלא נשלח.`

**d. Before the button.**
- If the check shows that reading marks files as done, an amber `.notice`, only when ticked files are tracked: `השליחה פותחת את הקבצים ב-Moodle. 3 מהם עלולים להיות מסומנים שם כ"הושלם".` For one: `השליחה פותחת את הקבצים ב-Moodle. אחד מהם עלול להיות מסומן שם כ"הושלם".`
- More than 50 ticked: `נבחרו 62 קבצים. בחשבון חינמי יש מקום ל-50 מקורות במחברת.` It doesn't block.
- The reminder, muted, here and nowhere else: `הקבצים הם של המרצים. מעלים רק מה שמותר, ולא משתפים את המחברת.`

**e. Buttons.** `שליחת 3 קבצים` / `שליחת קובץ אחד` (primary), `ביטול`. With nothing ticked the button says `שליחה`; pressing it shows `צריך לבחור לפחות קובץ אחד.` and moves the focus to the first checkbox.

### 4. Sending (must)
- One file at a time. A `<progress>` and one line: `שולחים 3 מתוך 12: <file>`. Under it the existing `צריך להשאיר את הדף פתוח.` (`handStay`). Warn on leaving the page.
- Button `עצירה`. The current file is finished first: `עוצרים אחרי הקובץ הנוכחי…`. Cutting an upload would leave a file nobody knows about.
- Google's limit of 20 a minute: `Google מבקשת להמתין. ממשיכים בעוד דקה.` It goes on by itself, because it is still the same press.
- **Paused**, with the rest kept:
  - Google: `Google מבקשת להתחבר שוב. הקבצים שנותרו מחכים.` Buttons `התחברות והמשך`, `עצירה`.
  - Moodle: `צריך להתחבר ל-Moodle ואז ללחוץ על "המשך". הקבצים שנותרו מחכים.` Buttons `openMoodle`, `המשך`, `עצירה`.
- Sending in another dashboard tab (use `navigator.locks`): `שליחה אחרת מתבצעת בלשונית אחרת. מכאן לא נשלח כלום.`

### 5. Result (must)
One summary line, which gets the focus:
- All: `✓ 12 קבצים נוספו למחברת "<name>".` One: `✓ הקובץ נוסף למחברת "<name>".`
- Some, amber: `נוספו 9 מתוך 12 קבצים למחברת "<name>".`
- None, amber: `לא נוסף אף קובץ.`

Then the files that were **not** added, open, one per line with the reason. The added ones are in a closed `<details>`: `נוספו (9)`.

| Case | Reason |
|---|---|
| Excel, video and other types | `NotebookLM לא מקבל קבצים מסוג XLSX.` |
| Too big | `גדול מדי: 240 MB. אפשר עד 200 MB.` |
| Moodle gave a web page, not a file | `נפתח כדף ולא כקובץ.` |
| Couldn't be read | `לא ניתן היה להוריד מ-Moodle.` |
| Google refused | `Google לא קיבלה את הקובץ.` |
| Notebook full | `לא נשלח: המחברת מלאה.` |
| Stopped | `לא נשלח: השליחה נעצרה.` |
| No clear answer | `לא ידוע אם הקובץ הגיע. כדאי לבדוק במחברת לפני ששולחים שוב.` |
| Google has it but is still working on it | `התקבל ב-Google ועדיין בעיבוד.` (in the added list) |

- Notebook full: stop at once, and add above the list `המחברת מלאה. בחשבון חינמי יש מקום ל-50 מקורות. את השאר אפשר לשלוח למחברת אחרת.`
- New notebook with no clear answer: stop. `לא ידוע אם המחברת נוצרה. כדאי לבדוק ב-NotebookLM לפני שמנסים שוב.`
- Buttons: link `פתיחת המחברת`; `המשך עם הקבצים שלא נשלחו`; `סגירה` (`close`).
- `המשך…` goes back to choosing, with only the files that can still work ticked. Unknown ones stay unticked, and wrong types are left out. That one button serves both retrying and choosing another notebook. After a new notebook was made, that one is selected, so a second is never created.

### 6. Settings (must)
A card `NotebookLM` after מידע-נט, only when connected. Copy the pattern of `Yedion()`:
- `✓ מחובר לחשבון Google.` (`pill ok`)
- `הניתוק מבטל את ההרשאה של התוסף ומוחק ממנו את הרישום של מה שנשלח. המחברות והקבצים נשארים ב-Google, ושם מוחקים אותם.`
- Button `testsDisconnect`; question `לנתק את NotebookLM?`; `ביטול`.
- If Google couldn't be told: `התוסף נותק, אבל ההרשאה ב-Google לא בוטלה. אפשר לבטל אותה בחשבון Google.` with a link to the account's connections page. This stays on screen.

### 7. Focus, screen reader, 400px (must)
- **Focus:** opening goes to the panel's heading (`tabindex=-1`); sending to the progress area; the end to the summary; closing back to the button. Escape closes only when nothing is being sent and no tick was changed.
- **Screen reader:** one `role="status"`, outside the card. It says the start, a pause, a wait and the summary, not every file. Reasons are linked to their checkbox with `aria-describedby`.
- **400px:** one column, the reason under the name, the select at full width, buttons wrap. File names use `<bdi>` and `overflow-wrap: anywhere`.
- **CSS:** reuse `.panelbox`, `.ask-acts`, `.starred`, `.notice`, `.field-error`. One new rule: `.nb-files { max-block-size: 24rem; overflow-y: auto; }`, so 60 files don't push the button away. Wait for the other agent before touching `style.css`.

### Corrections to the plan
**Must**
1. **Never upload a web page by mistake.** A logged-out Moodle answers with an HTML page. Check the answer's address and type before every upload: a login page means "paused", any other HTML means `נפתח כדף ולא כקובץ.`
2. **Tracking can be known before sending.** `core_courseformat_get_state` has `completionstate` only for items with a completion setting (checked, see "Before building"). Save that it is there in `SearchItem`. It doesn't say whether viewing alone completes the item, so the text says "עלולים". An older saved list lacks it: say it about all files, without a number.
3. **Remember only** the file ID, notebook ID, date and "unknown". Don't save notebook names. Never send the study pack's notes: `lib/pack.ts` promises that.
4. **Check the account choice of `getAuthToken`.** I believe it uses the accounts Chrome itself is signed in to. If the student's Chrome is on the college account, the feature would be refused. Test this first, before the rest is built.
5. **Check what Google returns after an upload:** accepted, or fully processed. Without a clear yes, use the "unknown" text.
6. **The privacy promise** in the README ("talks only to Moodle and מידע-נט", "sends two things only", "only addresses that end in `colman.ac.il`") and in STORE.md must change in the same version.

**Should**

7. Check whether the API lists a notebook's sources. If so, use that for "already sent" and for a full notebook, and drop our own record.
8. Check that `identity` can be optional, and that the permission can be cancelled at Google without another host permission.

### Left out
Sending from a file's row, files inside folders, text pages and links, renaming a new notebook, updating or deleting in the notebook, a "sent" mark in the normal file list, going on after the page is closed, and showing the account's address (it needs another permission).

**Not checked:** I read the code and two older pictures of the files tab (1440 light, 400 dark). I didn't read Google's documentation myself; those facts come from `docs/NOTEBOOK.md`, and points 4 and 8 are from memory. The biggest risk is point 4.
