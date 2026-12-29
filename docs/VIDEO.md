# A tab for the recordings, with download (0.28.0)

The user on 2026-12-25: "add to the plan video download helper extension features, meaning a click button to download the video and audio in a specific quality so I can use the video, do that".

And a few minutes later: "also add an option to go to the zoom recording of a specific class. I want a new tab for all the recordings".

## Downloads: decided and planned (user, 2026-12-25, 11:48)

The user: "i want you to do it as im a inrolled student and allowed to do so, we wont place the moodle hlper on the store than". And: "a drop down option to download full qualiy or compressed for under 200MB file". So downloads are built, for the user's own studying, and the extension does not go to the store. This replaces what "Limits", "Consequences" and the design below say about how a file is saved.

**How, without faking anything.** The video server answers only requests that come from Moodle's page. So Moodle's own video page (`viewvideo.php`, in a background tab) makes the request, with its real address. The extension changes only the answer's headers, for that one address and that one tab (`declarativeNetRequestWithHostAccess`, session rules):

- `content-disposition: attachment; filename*=…` on the page's own click on the file: Chrome saves it, with progress and cancel in its downloads.
- `access-control-allow-origin` on reading parts of the file, for the sound and the smaller copy.

Tried on a local server that refuses strangers: 3 MB saved with a Hebrew name, and parts read (206). On the real page (one recording, not played): MP4, 442 MB, `206` for the player. Never set or change a request header such as `Referer`.

**Choices**, in one drop-down per lesson, only on a press:

| Choice | How |
| --- | --- |
| `איכות מלאה` | Saved by Chrome as it is. Built first |
| `מוקטן, עד 200 MB` | Mediabunny (WebCodecs) in the Moodle tab: smaller picture and bit rate, counted from the length so that the file stays under 200 MB. How long a lesson takes is to be measured |
| `רק קול` | The sound track copied without re-encoding, `.m4a` |

Access to `https://colmanstreaming.openapp.co.il/*` is optional and asked at the first press.

**Full quality works (user, 25 December: "it works well").** Next, 0.32.0: the drop-down with the copy under 200 MB and the sound.

**Measured on a real recording (12:10, in memory only, nothing kept):** 2:35 hours, 442 MB, H.264 1280 x 720 at 25 frames per second, AAC 63 kbps. Mediabunny in the page, 8 cores and no graphics card:

- Same picture size, 5 to 10 frames per second: 27 to 46 times faster than real time, so a few minutes for the whole lesson, plus reading the file. Making the picture smaller too was only 4 times faster: not done.
- Slides and handwriting stayed readable at the rate that this length needs.
- **The encoder overshoots:** aimed at 185 MB, one minute of it pointed to 211 MB for the lesson. So: a trial piece first, correct the rate by what came out, aim well below 200 MB, and check the real size at the end.

**Built and measured on the same recording (0.32.0, 13:25, the test file is deleted):**

- 442 MB became 166 MB in 2 minutes with the tab in sight: 5 frames per second, picture 61 kbps. A hidden tab was 2 to 2.5 times slower in the tests. In the one frame looked at, slides and handwriting were readable, slightly softer; faint grey small print was lost.
- The sound is copied: a test compares its packets with the source, byte for byte.
- The first real run gave 200.2 MB: the sound's rate was taken from the first seconds (63 kbps, really 76). Now the whole sound is measured, and a file over the limit is made once more by what the first one came out at. Tried on the real recording: the second pass gave 165.1 MB. If it is still over, the bar says so.

### The drop-down: design by `ux-expert`, 2026-12-25 (0.32.0)

Decided from it: one bar for a long job, in `App`, the same in all tabs; full downloads of other lessons do not wait; 1 MB = 1,000,000 bytes everywhere; "נשמר" only when it is known; too long to fit is said before starting; the names end with `מוקטן`. The aim is 165 MB, because the encoder overshoots. With `רק קול` the view select stays: that both views have the same sound was never checked.

#### The panel under the row

- **Order:** `איכות`, its hint, `תצוגה` (only with two views), the buttons. The default is always `איכות מלאה` and `מסך משותף`.
- **With `רק קול`,** hide `תצוגה` and use `מסך משותף`, as in the earlier design. That both views have the same sound is still not confirmed; if you can't confirm it, keep the select.
- **Buttons:** `התחלת ההורדה` (primary) and `ביטול`. Not a second `הורדה`: the row's button already has that name.
- The row's button gets `aria-expanded`. One panel at a time.
- `<label>` around each select. The hint has an id, and the `איכות` select points to it with `aria-describedby`.
- At 400 px the selects are one under the other, full width.

| Choice | Hint |
| --- | --- |
| `איכות מלאה` | `הקובץ המקורי. הגודל לא ידוע מראש.` |
| `מוקטן, עד 200 MB` | `התנועה בתמונה פחות חלקה. בשיעור ארוך זה לוקח כמה דקות.` |
| `רק קול` | `קובץ קול בלי תמונה. לוקח עד 2 דקות בערך.` |
| Smaller copy or sound, while another runs | `אפשר להתחיל רק אחרי שהפעולה הנוכחית תסתיים.` The start button is `aria-disabled` and points to this line |

The full download keeps its present texts under the row.

#### The bar

```css
.job-bar {
  position: sticky; inset-block-end: 0; z-index: 2;
  display: grid; gap: var(--s2);
  padding: var(--s3) var(--s4);
  border-block-start: 1px solid var(--control);
  background: var(--surface);
}
.job-bar progress { inline-size: 100%; accent-color: var(--ink); }
html:has(.job-bar) { scroll-padding-block-end: 8rem; }
```

Check that its `z-index` is below any menu and that it covers no focused button.

First line, bold, always: the course and the lesson, `מבוא לניהול · יום ג׳, 22 בדצמ׳`. Under it:

| State | Text | Buttons |
| --- | --- | --- |
| Opening and reading | `קוראים את הסרטון…` | `ביטול` |
| Shrinking, time not known yet | `מקטינים את הסרטון: 2%. עוד לא ידוע כמה זמן נשאר.` | `ביטול` |
| Shrinking | `מקטינים את הסרטון: 34%. נשארו בערך 6 דקות.` | `ביטול` |
| Last minutes | `נשארה בערך דקה.`, then `נשארה פחות מדקה.` | `ביטול` |
| Sound | `שומרים את הקול: 34%.` | `ביטול` |
| Quiet line in all of these (must) | `צריך להשאיר פתוחים את הדף הזה ואת לשונית Moodle שנפתחה.` | |
| Done, known to be saved | `✓ הסרטון המוקטן נשמר: 143 MB. הקובץ נמצא בהורדות של Chrome.` | `סגירה` |
| Done, saving not confirmed | `הסרטון המוקטן מוכן: 143 MB. הוא אמור להופיע בהורדות של Chrome.` | `סגירה` |
| Sound done | the same two, with `קובץ הקול נשמר` or `קובץ הקול מוכן` | `סגירה` |
| Already small | `ההקלטה כבר קטנה מ-200 MB: 143 MB. לכן היא יורדת כמו שהיא, בלי הקטנה. ההתקדמות נמצאת בהורדות של Chrome.` | `סגירה` |
| Came out over 200 MB (amber) | `הסרטון הוקטן, אבל הקובץ עדיין גדול מ-200 MB: 212 MB. הוא נשמר בכל זאת.` If saving is not confirmed, end with `הוא אמור להופיע בהורדות של Chrome.` | `סגירה` |
| Too long to fit, before starting (amber) | `ההקלטה ארוכה מדי להקטנה עד 200 MB. אפשר להוריד באיכות מלאה או רק את הקול.` | `סגירה` |
| Cancelled | `הפעולה בוטלה. לא נשמר קובץ.` | `סגירה` |
| Failed (amber) | `ההקטנה נכשלה. לא נשמר קובץ. אפשר לנסות שוב או להוריד באיכות מלאה.` Sound: `שמירת הקול נכשלה. לא נשמר קובץ.` | `ניסיון נוסף`, `סגירה` |
| The Moodle tab was closed (amber) | `לשונית Moodle נסגרה, ולכן הפעולה נעצרה. לא נשמר קובץ.` | `ניסיון נוסף`, `סגירה` |
| Logged out or page didn't open | the present `recNoPage` | `ניסיון נוסף`, `סגירה` |
| This browser can't do it | `הדפדפן הזה לא יכול להקטין את הסרטון. אפשר להוריד באיכות מלאה.` | `סגירה` |

- **Numbers:** isolate `143 MB` and `34%`, as in the hand-in errors. Whole MB, rounded up. Show the same unit the limit uses (1 MB = 1,000,000 bytes), or a file of 205,000,000 bytes would read "over 200 MB: 196 MB".
- **Time left:** whole minutes, changed at most every 10 seconds, and only once the speed is steady.
- **A result stays until `סגירה`,** or until a new job replaces it. It never disappears by itself: the student may come back after ten minutes.

#### Leaving the dashboard

- **Must:** `beforeunload` from the start until the result. The browser shows its own question; its text can't be changed.
- **Must:** if the student leaves anyway, the job stops, the Moodle tab closes and no partial file is left. Nothing is said on the next visit.
- Changing tabs in the dashboard, closing the card, the days filter and `עדכון הרשימה` stop nothing.

#### Focus and screen reader

- **Must:** the panel opens with focus on `איכות`. Escape and `ביטול` return to the row's button.
- **Must:** after `התחלת ההורדה` the panel closes and the focus goes to the bar's text (`tabIndex=-1`).
- **Should:** on `ביטול` in the bar the focus stays in the bar, on the result. On `סגירה` it goes to the row's button if it is on screen, else to the open tab's link.
- **Should:** `role="status"` hears only the start and the result, never the percent. `<progress>` carries that, with an `aria-label` of `מקטינים את הסרטון` or `שומרים את הקול`.

## What is meant

A sixth tab, הקלטות: the courses as cards (0.26.0), and in each its recordings, newest first, one per line: date, name, length. A press goes to the Zoom recording of that lesson. Moodle's own course videos are in the same list.

One press beside a video of a course: choose a quality, or only the sound, and Chrome saves the file. For the user's own studying, from courses they are enrolled in.

## What is known

- Six of nine courses have "course videos" in Moodle itself: `/blocks/video/videoslist.php?courseid=` (name, length, owner, date; 10 per page). See [FEATURES.md](FEATURES.md).
- 13 Zoom activities; their recordings are on `/mod/zoom/recordings.php?id=` as links to Zoom, with a viewing password.
- A few links go to other sites. Course 1040 has short clips inside text pages, which the extension must not open, because Moodle marks them as done.

## Limits

- Only the videos that the college's site itself serves to the logged-in student. No protection (DRM) is removed, and a video whose owner switched downloading off is not taken another way: it gets a link only.
- The extension may ask for access to `*.colman.ac.il`, and for the sound also to `https://colmanstreaming.openapp.co.il/*` (user, 2026-12-25: "yes, add sound-only downloads"). That one is optional, asked at the first press on the sound, and used for nothing else.
  Zoom, YouTube and others stay links, unless the user decides otherwise.
- `downloads` would be a new permission. Decide only when it is known that a plain link is not enough.
- Only on a press, one at a time, nothing in the background. No video address is saved, because it can hold a personal key.

## Found on the real site (2026-12-25, one video opened, not played)

- "הקלטות הקורס" is `/blocks/video/videoslist.php?courseid=`: a table with name, group, length, owner, creation date, 10 rows per page, sortable. Every row links to `/blocks/video/viewvideo.php?id=&courseid=&type=`. It is Moodle's `local_video_directory` plugin.
- The video page has a plain `<video>` with one source: an MP4 on `colmanstreaming.openapp.co.il`, without keys in the address and without DRM. The sample: 74 minutes, 1280 x 720, 231 MB; the server answers partial requests.
- **One quality only** in the sample. The player has a quality menu for streams, but no stream was offered. So a choice is shown only where more than one source exists; nothing is re-encoded.
- **No separate sound track.** "Only the sound" means copying the AAC track out of the MP4 in the browser. That needs to read the file, so access to `colmanstreaming.openapp.co.il`, a site outside the current limit.
- The site has no download button of its own, and nothing on the page forbids it.

## Consequences

- Saving the video: `chrome.downloads.download(address)`. It needs the `downloads` permission (ask for it at the first press, as an optional permission), but no access to the video site.
- The sound: approved by the user on 2026-12-25. Copy the AAC track into an M4A file without re-encoding, reading the file in parts so that 231 MB never sit in memory. Without the access, the video download still works.
- The list is read from pages, so a Moodle update can break it. Say so on the screen instead of showing an empty list.

## Design by `ux-expert`, 2026-12-25

### The tab

`הקלטות`, id `recordings`, between חומרי לימוד and מערכת שעות. No number and no "חדש": nothing is checked in the background. Olive, which no course uses.

```css
.tabs { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.tabs.recordings, .sheet.recordings, .tabs [href='#recordings'] {
  --t: #b7ae7e;
  --sheet: light-dark(#f2f0e4, #232320);
  --closed: light-dark(#efecdc, #38372c);
}
@media (max-width: 62rem) { .tabs a { font-size: 0.875rem; } } /* before the 48rem rules */
@media (max-width: 48rem) { .tabs { gap: 3px; } }
```

Below 22rem: `repeat(3, …)`, two rows.

### Cards and rows

Every course has a card from the first moment, in the fixed course order; cards fill in as pages are read, one page at a time, so nothing moves.

| Closed card | Under the name |
| --- | --- |
| Waiting | `טוענים…` |
| Has recordings | `12 הקלטות` (one: `הקלטה אחת`), then `האחרונה: 24 בדצמ׳ · שם ההקלטה` |
| Both sources read, none found | `אין הקלטות` (does not open) |
| Failed | `לא נטען` pill |
| One source failed | the count and a `חלק לא נטען` pill |

Rows newest first (sorted by us), undated last. Column titles `הקלטה`, `תאריך`, `פעולות`.

- Name: a link in a new tab. For Zoom the `aria-label` also has the date, because names repeat.
- Under it, quiet: `Zoom`, or `Moodle · קבוצה 2 · 74 דקות`, without missing parts.
- Date: Zoom `הוקלט: 24 בדצמ׳`, Moodle `הועלה: 24 בדצמ׳`, none `לא ידוע`.
- End: Zoom `העתקת הסיסמה`; Moodle `הורדת וידאו` and `רק קול`. At 400 on their own line.
- A Moodle video has its creation date, not the lesson's, so matching it with a Zoom recording would be a guess: both rows show with their source. Only rows with the same link are merged.

### Zoom password

A copy button only. For 3 seconds, `role="status"`: `הסיסמה הועתקה`. Copying failed: `לא ניתן להעתיק. הסיסמה:` and the password as selectable text. No password, no button. Never saved.

### Video

- With one quality a press starts at once. More than one: `באיזו איכות להוריד?`, one button per quality, highest first, `ביטול`. The size is not promised before the download: it is not known without access to the video site.
- First time: `Chrome ישאל עכשיו אם לאפשר לתוסף לנהל הורדות. האישור נחוץ כדי לשמור את הסרטון.` with `המשך`, `ביטול`.
- Started: `ההורדה התחילה. ההתקדמות והביטול נמצאים בהורדות של Chrome.` Chrome handles progress, cancel and a full disk.
- Refused: `ההרשאה לא אושרה, ולכן הסרטון לא הורד. אפשר לצפות בו ב-Moodle.`
- Not started: `ההורדה לא התחילה. אפשר לנסות שוב או לפתוח את הסרטון ב-Moodle.`
- Switched off by the owner: `ההורדה לא זמינה לסרטון הזה.`
- File name: `course - date - name.mp4`, the sound `.m4a`.

### Only the sound

- Before the first permission question: `כדי לשמור רק את הקול, התוסף צריך לקרוא את הסרטון מהאתר שבו הוא נשמר: colmanstreaming.openapp.co.il. Chrome ישאל עכשיו אם לאפשר גישה לאתר הזה. התוסף ישתמש בה רק לשמירת קול, ורק אחרי לחיצה על "רק קול".` with `המשך`, `ביטול`.
- Refused: `הגישה לא אושרה, ולכן לא ניתן לשמור רק את הקול. הורדת הווידאו לא תלויה בגישה הזו.` and `ניסיון נוסף`.
- Running: `<progress>`, `שומרים את הקול: 34% (78 מתוך 231 MB). צריך להשאיר את הדף פתוח.`, `ביטול`. One at a time; the other `רק קול` buttons wait. Changing tabs of the dashboard does not stop it. A screen reader hears the start and the end only.
- Done `הקול נשמר. הקובץ נמצא בהורדות של Chrome.`; cancelled `השמירה בוטלה.`; failed `שמירת הקול נכשלה.` and `ניסיון נוסף`; full disk, only when the browser says so, `אין מספיק מקום פנוי במחשב.`; no sound `לא נמצא בסרטון קול שאפשר לשמור.`
- Leaving the page meanwhile: the browser's own question (`beforeunload`). No partial file is left.
- Call `chrome.permissions.request` directly in the press on `המשך`, before any reading, or Chrome may refuse it.

### States

- Top line: `נקרא מ-Moodle: 25 בדצמ׳ 2026, 8:26` and `עדכון הרשימה`; while reading `טוענים הקלטות: 3 מתוך 9 קורסים`. The list lives until the page is reloaded; nothing is saved.
- Update failed: the old list and its time, amber `העדכון נכשל. מוצגת הרשימה הקודמת.`
- The page has changed, amber: `דף ההקלטות ב-Moodle השתנה, והתוסף לא מצליח לקרוא אותו. ייתכן שחסרות הקלטות.` with `פתיחת ההקלטות ב-Moodle`. The course gets `לא נטען`, never `אין הקלטות`.
- None anywhere, all read: `לא נמצאו הקלטות בקורסים שלך.` Logged out: the notice of the other tabs.
- Days filter: yes, `הוקלטו או הועלו:`, `back`, with the month; shown from the start. Empty, only when all is read: `לא נמצאו הקלטות בתאריכים האלה.` A course that failed always stays.
- Search: no, recordings are not saved. No links from the timetable or the top cards: they show what is ahead.
- One quiet line at the bottom, only when something can be downloaded: `ההורדה מיועדת ללימוד האישי שלך.`

### Rows, second design by `ux-expert`, 2026-12-25 (replaces the rows above and part of "Video")

One row per lesson. Column titles `הקלטה`, `צפייה`, `הורדה`.

- **Title:** the lesson's date, `יום ג׳, 22 בדצמ׳` (with the year when it is not this year), plain text; under it, quiet, `74 דקות`, with a group `74 דקות · קבוצה 2`.
- **צפייה:** links in a new tab, `מסך משותף` (shared) first, then `תצוגת דובר` (active). **הורדה:** `וידאו`, `רק קול`. Labels for a screen reader: `מסך משותף: יום ג׳, 22 בדצמ׳, 74 דקות`, and so on.
- At 400: title and length, then `צפייה:` with the links, then `הורדה:` with the buttons, each on its own line.
- `וידאו` on a pair asks `איזו תצוגה להוריד?`: `מסך משותף`, `תצוגת דובר`, `ביטול`; only that video's page is read. The quality question follows only when there is more than one. One view and one quality starts at once.
- `רק קול` once per lesson, no question, from the `מסך משותף` file.
- Files: `course - 2026-12-22 - מסך משותף.mp4`, `course - 2026-12-22.m4a`.
- **Pair:** same course, day, group and length, with exactly one `shared` and one `active`, after all pages of the course are read. Anything unclear stays separate rows.
- **Several on one day:** one row each, longest first, no numbering; short ones are never hidden.
- **No pair:** the same row with its one link. Unknown view: `צפייה`. No date in the name: the title is the video's name, under it `הועלה: 24 בדצמ׳ · 74 דקות`, link `צפייה`.
- **Closed card:** `12 הקלטות` counts rows, then `האחרונה: יום ג׳, 22 בדצמ׳`, or `האחרונה: 24 בדצמ׳ · שם הסרטון`.
- **Zoom's own page:** first compare its days with Moodle's list. No day missing in the list: do not build the Zoom reading or the password button.
  Else a day without a Moodle recording gets its row: under the date `Zoom`, link `צפייה ב-Zoom`, button `העתקת הסיסמה`, no download; an unreadable date is `תאריך לא ידוע`.
  A day that is already in the list gets no second row, but once at the bottom of the open card: `בדף Zoom של הקורס יש הקלטות נוספות מימים שכבר מופיעים כאן: 8.` with `פתיחת ההקלטות ב-Zoom`, one link per activity.
- **Decided 2026-12-25:** the six courses with Zoom activities are exactly the six with videos in Moodle's list, and in the one course compared the days match (8 and 8). So 0.28.0 reads Moodle's list only: no `recordings.php`, no Zoom rows, no password button. A link in the row opens the Zoom recording's copy in Moodle.
  Add the Zoom part only if the user misses a lesson.
- A row can have no link (in the scan of 22 December the first page of course 241 had 10 rows and 6 different links): show it without a link and without download.
- To confirm on one real pair: `shared` is the screen, `active` the speaker, and both have the same sound.

### Check on the real site before building

Looked on 2026-12-25, 08:40: in the computer course the Zoom activity is not marked as done by opening, and its page has no link to recordings; the recordings are in הקלטות הקורס. So a course can have one source only, and that is no failure.
In the strategy course the Zoom activity was not on the page that opened (probably in a closed section); still to be seen.

**Strategy course, 25 December, 09:20 (course page, its Zoom activity and one list opened, by clicking):**

- The Zoom activity has no completion mark. Its "צפיה בהקלטות" button leads to `/blocks/video/videoslist.php`, not to `recordings.php`. So **the college copies the Zoom recordings into Moodle's own list**, and that list is the main source.
- Names there are `<course> (DD-MM-YYYY) - shared` or `- active`: the shared screen, or the active speaker. In all 10 rows of the first page the creation day was the lesson's day, and each recording was there twice with the same length. Some are only a few minutes long. All had `type=2`.
- So the row's date can be `הוקלט` when the name has a date, and a pair (same course, same day, same length, `shared` and `active`) is one lesson with two views. This replaces "a Moodle video has its creation date, not the lesson's" above.
- `recordings.php` still answered for this same activity in the scan of 22 December: 8 rows with date, a link to `/mod/zoom/loadrecording.php` and a password. No page links to it here. Whether it holds lessons that the list lacks is not known.

- Second page: 8 more rows, 4 more lesson days, all in pairs, creation day = lesson's day, and **two empty rows at the end of the table**, which must be skipped. In total 18 files = 9 recordings on 8 days; `recordings.php` had 8 rows. So nothing suggests that Zoom's page holds more.

**Moodle remembers a search for the whole login, over all courses (25 December, 09:58).** The "צפיה בהקלטות" button of a Zoom activity opens the list with `&name=<course>`, and from then on every course's list is filtered by that name: 0 videos elsewhere, and 2 missing in the course itself.
An empty `name=` does not clear it. What does is the call the page makes when its search box is emptied: `block_video_search_in_table` with `tabletype` and `courseid` and no `searchtext`. The extension makes it only when it sees a filter, once per course; if a filter stays, the course says "לא נטען" or "חלק לא נטען". So a search the student typed on that Moodle page is emptied too.
A course without videos has `0 סרטונים` and no table.

**Result on the real courses (10:02):** 93 lessons in six courses, 21 requests one at a time, 6 seconds. 57 have both views, 36 only one (35 of them in one course, all `active`). None without a date or a link.

Still open:

- Whether the Zoom date is the lesson's date; if not, `הועלה`.
- How long nine courses, their extra pages and 13 Zoom pages take, one by one.

### Pictures

Six tabs with two "1 חדש" at 1440, 780, 400 and 320; cards while loading, loaded, none, failed, partly failed, long name; an open card with both sources, no date, no password; under a row each question, refusal and state; page changed, update failed, logged out, a filter that hides something. Dark and light, real course colours.

Still open besides that: whether other videos have more than one quality (`type`).

## All the recordings of a course (1.8.0)

User, 2026-12-26: "I don't want to download one by one, I want another option to download all the videos from the whole course with the same features of the quality and to choose like what I want to download. Just add a note that it will take time because it's a lot of files."

- **In the course's card:** one button for the whole course. It opens a panel: a tick for each recording (all ticked or none, as in "הורדת קבצים"), one quality for all (full, up to 200 MB, sound only) and one view (shared screen or speaker; a lesson with only one view gives that one). One date filter for the tab stays as it is.
- **The note:** it takes long because there are many files, with a rough size for full quality. Measured: 442 MB for 155 minutes and 231 MB for 74, so about 3 MB a minute. Shrinking took 2 to 5 minutes a lesson.
- **One after another**, on the job bar that exists: "3 of 12", the lesson, progress, cancel. One failure does not stop the rest. At the end: how many came down, which did not, and one more try for those only.
- **Full quality:** the next one starts only after Chrome finished the last, or several GB would run at once. Knowing that needs the `downloads` permission, which is optional already and asked at the press (as for class files).
- **As before:** only on a press, Moodle's own page asks for the file, no address is saved or logged, no partial file after a cancel. The page must stay open. Logged out in the middle: it pauses, as class files do.
- Real check: two short recordings, never a whole course.

### Screen (`ux-expert`, 2026-12-26)

**Button:** `הורדת הקלטות`, first line in the open card like `הורדת קבצים` (`aria-expanded`, course in the `aria-label`). Hidden when fewer than two shown rows have a link.

**Panel** (`panelbox nb`, `nb-tick`, `nb-files`), in this order:

1. Title `הורדת הקלטות`, focused on opening.
2. `איכות`: the same three, default full. `תצוגה`: default `מסך משותף`; only if a ticked lesson has two views, and hidden for sound. If some have one: `כשיש רק תצוגה אחת, היא תרד.`
3. `מה להוריד?`, `בחירת הכול (12)`, the list (max 16rem), **all ticked**. Row: `יום ג׳, 22 בדצמ׳ · 74 דקות · קבוצה 2`; no date: name, then `הועלה: …`. No link: a closed `אי אפשר להוריד מכאן (2)`, reason `הקישור חסר ב-Moodle`. Under a date filter only its rows: `לפי סינון התאריכים: 5 מתוך 12 הקלטות.`
4. The note, one live line. Full: `יש הרבה קבצים, ולכן זה ייקח זמן: בערך 5.4 GB.` Small and sound: `יש הרבה קבצים, ולכן זה ייקח זמן: עד 60 דקות בערך.` For 2 to 4 ticked `זה ייקח זמן: בערך 900 MB.` / `זה ייקח זמן: עד 15 דקות בערך.`, for one only the amount. Full is 3 MB a minute (`לפחות` when a length is missing), small 5 minutes each, sound 2; above 60 minutes rounded up to hours: `שעתיים`, `3 שעות`.
5. While a permission is missing: `Chrome יבקש אישור לנהל הורדות ולגשת לאתר ההקלטות: colmanstreaming.openapp.co.il‏.` One `permissions.request` with `downloads` and the video address, first in the press. Refused: `nbRefused`, and the panel and ticks stay.
6. `הורדת 12 הקלטות` / `הורדת הקלטה אחת` / with none `הורדה`, which says `צריך לבחור לפחות הקלטה אחת.` Then `ביטול`. Escape closes only if no tick was changed.

**Bar:** title: the course. `הקלטה 3 מתוך 12 · יום ג׳, 22 בדצמ׳`, then `מורידים את ההקלטה: 40%.` / `מקטינים את הסרטון: 40%.` / `שומרים את הקול: 40%.` One progress for the whole queue, no "minutes left". Full: `nbAskEach`; an open save window is not "stuck", and closing it means not saved. `צריך להשאיר את הדף הזה פתוח ואת המחשב דולק.`; small and sound: `צריך להשאיר פתוחים את הדף הזה ואת לשונית Moodle שנפתחה, ואת המחשב דולק.` Button `עצירה`: finished files stay, the partial one is removed. A real logout only: `צריך להתחבר ל-Moodle ואז ללחוץ על "המשך". 9 הקלטות מחכות.` (`הקלטה אחת מחכה.`), `פתיחת Moodle`, `המשך`, `עצירה`.

**End:** `✓ 12 הקלטות ירדו למחשב.` / `✓ ההקלטה ירדה למחשב.` Some, amber: `ירדו 10 מתוך 12 הקלטות.` / `ירדה הקלטה אחת מתוך 12.` / `לא ירדה אף הקלטה.` Stopped: `ההורדה נעצרה.` first. `לא ירדו (2)`: closed list, max 8rem, links with a reason: `דף הסרטון לא נפתח.` `לא נמצא קובץ וידאו.` `אין קול שאפשר לשמור.` `ארוכה מדי להקטנה. אפשר באיכות מלאה.` `הקובץ לא נשמר.` `ההורדה נכשלה.` None after a stop. `ניסיון נוסף ל-2 הקלטות` / `ניסיון נוסף להקלטה אחת`, only what can still work. Over the limit: `2 מהן גדולות מ-‎200 MB.` / `אחת מהן גדולה מ-‎200 MB.` `ירדו` only for what Chrome reports complete.

**Rows' own buttons** stay pressable; their panel says `recBusy`, now for full quality too. While a job runs, `הורדת הקלטות` moves the focus to the bar.

**Focus:** start to the bar, pause to its message, end to the summary, close to the course's button. The status says start, pause and end only. At 320 to 400px no sideways scroll, and the bar never covers a focused control.

**Found while building:** Chrome reports small and sound files as complete too, so `ירדו` is said for them as well.

**Later:** both views at once. **Must solve:** two groups on one day get the same file name; Chrome numbers them, so add the group to the name.

## Long lessons in parts (1.9.0)

User, 2026-12-27, about "ההקלטה ארוכה מדי להקטנה עד 200 MB": "add to the plan, need to somehow solve this".

**Cause:** the sound is copied as it is and the picture needs at least 40 kbps. With sound of 76 kbps, a lesson above about 190 minutes does not fit in the 165 MB that are aimed at; with louder sound even earlier.

**Solution:** split it into the fewest equal parts that fit, each a video of its own under 200 MB. The sound stays untouched and the picture gets more bits than in one file. NotebookLM takes each part as a source.

Not chosen: sound encoded again (worse voice, and not every Chrome can encode AAC), a picture under 40 kbps (text gets hard to read).

- The cut is at the edge of a sound packet, so no sound is lost or doubled between parts.
- **Each part is a run of its own, in a new Moodle tab:** Chrome may ask before a second download from the same tab, and that tab is hidden. It also keeps only one part in memory.
- Names end with the part and how many there are. The bar shows which part runs, and one progress for the whole lesson.
- Stopped or failed after a part was saved: the bar says that this part is saved, never "לא נשמר קובץ". Another try goes on from the missing part.
- "Too long" is gone, also from the queue of a course.

## When it goes silent (1.9.1)

Seen twice in tests on 2026-12-27: the second sound file of a queue stood at 100%, and Chrome never got a file. No message for a minute counts as stuck. Now a new tab starts it again, once for each recording; silent again, it says that it failed, as before.

**Not reproduced on 2026-12-29,** so the cause is not known. No stall in:

- about 1200 sound files in the test browser, alone and in a queue, with up to six browsers, in fresh and in warm ones, and beside others that encode video;
- 885 runs of the library's copy in Node, with the file in pieces of random size and delay.

That the script "sends no end" was a conclusion; what was seen is only the 100% and the missing file. "100%" is rounded, so it can also be the last 0.15 seconds of a 30 second file.
