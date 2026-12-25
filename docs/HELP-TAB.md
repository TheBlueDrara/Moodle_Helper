# A help tab with all the guides, and the messages tab last (0.37.0)

Asked by the user on 2026-12-25: "move messages tab to the end is its least used, show a number of new messages on the tab if there are new things, add a new tab of HELP and list all the guides there in Blocks and create more guided for each Tab and topic".

## Plan (main session)

1. **Order of the tabs:** homework, tests and grades, class files, recordings, timetable, messages, help. Messages are the last tab with content; help comes after them.
2. **The number of new messages** exists already and moves with the tab. Nothing is shown when nothing is new. The help tab never has a number.
3. **Help tab** (`#help`): the guides as a grid of blocks, in the style of the course cards that the user likes. A press opens the guide in the tab; its address is `#help/<guide>`, so Back, reload and links work.
4. **Guides:** at least one for each tab, plus topics that need steps of their own. The NotebookLM guide moves in as it is; the user called it perfect.
5. **Every guide has the same form:** a few steps, each one picture and one short sentence, no closing notes. The user removed those from the first guide.
6. **Pictures** are real screens of the extension with invented courses. They are made by one script, so that they can be made again when a button changes.
7. The old `help.html` leads to the new place, so that no link breaks. Links to help inside the panels go straight to their guide.

## The tab bar with seven tabs, by `ux-expert`, 2026-12-25

Help is a narrow tab at the end: the word on wide windows, "?" below 62rem, the word again in the two-row layout. Rendered at ten widths from 320 to 1440; the bar keeps its height (65 px, 71 below 48rem, 133 in two rows).

**Must**

```tsx
<span class="q" aria-hidden="true">?</span><span class="help-word">עזרה</span>
```

```css
.tabs { grid-template-columns: repeat(6, minmax(0, 1fr)) minmax(0, 0.6fr); }
.tabs .q { display: none; }

@media (max-width: 62rem) {
  .tabs { grid-template-columns: repeat(6, minmax(0, 1fr)) 2.5rem; }
  .tabs .q { display: inline; }
  .tabs .help-word { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); }
}
@media (max-width: 48rem) {
  .tabs { grid-template-columns: repeat(6, minmax(0, 1fr)) 1.75rem; column-gap: var(--s1); }
}
```

The existing `22rem` block becomes `24rem` (at 360 px in one row "הקלטות" is slightly too wide), and in it:

```css
.tabs { grid-template-columns: repeat(4, minmax(0, 1fr)); column-gap: var(--s2); }
.tabs .q { display: none; }
.tabs .help-word { position: static; inline-size: auto; block-size: auto; clip-path: none; }
```

These stay after the base `.tabs` rules. No sticky offset changes its value; the 133 px ones start at 24rem with their block.

```css
.tabs.help, .sheet.help, .tabs [href='#help'] {
  --t: light-dark(#c4a49a, #c9a99f);
  --sheet: light-dark(#f5edea, #242121);
  --closed: light-dark(#f3e6e2, #3a3230);
}
```

**Should:** `title="עזרה"` on the tab, for the "?" sizes.

**Not checked:** the word "עזרה" in the two-row layout, and the real page.

## The guides, by `help-expert`, 2026-12-25

**Help tab: 12 guides (must)**

Dropped:
- First setup: `Page.tsx` hides the dashboard until setup is done, so nobody could read it there. README has it.
- Search, filters, exam calendar, ZIP download: their labels are enough.

Alt text (must) = `<place>: <sentence>.`; for drawings `איור: <place>, <sentence>.` Below, each step is: sentence | place | red frame. **D** = drawing. *Note* = muted line at that step.

### 1. Guides

**מתחילים**

`yedion` · **חיבור מידע-נט** · ציונים, מבחנים ושיעורים במקום אחד. Start: `#tests`
1. לוחצים "חיבור מידע-נט" | לשונית מבחנים וציונים, not connected | that button. *Note:* `Chrome יבקש גישה. מאשרים.`
2. לוחצים "פתיחת מידע-נט" ומתחברים | לשונית מערכת שעות, no lessons yet | that button
3. לוחצים "טעינת מועדי המבחנים" | לשונית מבחנים וציונים, no exams yet | that button
4. לציונים: "הצגת מחברות - בחינה", ואז "ביצוע" | תפריט בחינות במידע-נט | "ביצוע". **D**

`popup` · **הרשימה לצד כל דף** · המטלות נשארות פתוחות בזמן הגלישה.
1. לוחצים על סמל התוסף ב-Chrome | סרגל הכלים של Chrome | our icon. **D.** *Note:* `לא רואים אותו? לוחצים על סמל הפאזל ומצמידים.`
2. לוחצים "השארת הרשימה פתוחה בצד" | החלון של התוסף | that button
3. הרשימה נשארת פתוחה בצד | הרשימה בצד הדפדפן | none

`reminders` · **תזכורות והתראות** · מתי להזכיר, ועל מה.
1. לוחצים "הגדרות" | ראש הדף | that button
2. בוחרים כמה זמן לפני המועד | הגדרות, תזכורות והתראות | the drop-down. *Note:* `תזכורות מגיעות רק כש-Chrome פתוח.`
3. מסמנים "התראה על ציון חדש ב-Moodle" | הגדרות, תזכורות והתראות | the checkbox

**מטלות** (start: `#tasks`)

`own-task` · **הוספת משימה שלי** · גם מה שלא מופיע ב-Moodle.
1. לוחצים "הוספת משימה" | לשונית מטלות | that button
2. ממלאים משימה, קורס ותאריך, ולוחצים "שמירה" | טופס המשימה, filled | "שמירה"
3. בסיום מסמנים את התיבה ליד המשימה | כרטיס הקורס, box not ticked | the box

`hand-in` · **הגשת קובץ** · מגישים מטלה בלי לפתוח את Moodle.
1. פותחים קורס ולוחצים "הגשה" | כרטיס הקורס, open | "הגשה"
2. לוחצים "בחירת קובץ" | חלון ההגשה, no file | that button. *Note:* `כמה קבצים, טקסט או קבוצה: מגישים ב-Moodle.`
3. בודקים את הפרטים ולוחצים "הגשת הקובץ" | חלון ההגשה, file chosen | that button
4. מוודאים שמופיע "הוגש לפי Moodle" | תוצאת ההגשה | that line

**מבחנים וציונים** (start: `#tests`)

`score` · **חישוב ציון ממבחן** · הערכה לפני שהציון מתפרסם.
1. ב"מחברת בחינה" מוצאים את מס' השאלון | שורת המבחן | "מחברת בחינה". *Note:* `למבחן רב-ברירה בלבד.`
2. לוחצים "שאלון ופתרון" ומורידים את הקובץ | שורת המבחן | that button
3. לוחצים "חישוב ציון" | שורת המבחן | that button
4. ממלאים מספר, בוחרים קובץ ולוחצים "חישוב" | טופס החישוב, filled | "חישוב". *Note:* `זה לא ציון רשמי.`

`needed` · **איזה ציון צריך במבחן?** · לפי הציונים והמשקלים שכבר יש.
1. פותחים "איזה ציון צריך במבחן?" | תחתית הלשונית מבחנים וציונים | that line
2. ממלאים ציון ומשקל לכל מרכיב | המחשבון, one part filled | the part's two fields
3. ממלאים "ציון רצוי בקורס" ולוחצים "חישוב" | המחשבון, answer showing | "חישוב"

**חומרי לימוד** (start: `#files`)

`notebook` · **מהקורס אל NotebookLM** · לומדים מהקבצים בעזרת AI. Moves in unchanged.

`pack` · **ערכת לימוד** · הקבצים החשובים בראש הקורס, עם הערות.
1. בתוך קורס לוחצים ☆ ליד קובץ | כרטיס הקורס, open | the star
2. ב"ערכת לימוד" לוחצים "הוספת הערה" | ראש הקורס, one starred file | that button
3. כותבים ולוחצים "שמירה" | תיבת ההערה, filled | "שמירה"

**הקלטות** (start: `#recordings`)

`recording` · **הורדת הקלטה** · סרטון מלא, מוקטן או רק קול.
1. פותחים קורס ולוחצים "הורדה" | כרטיס הקורס, open | "הורדה"
2. בוחרים איכות ולוחצים "התחלת ההורדה" | אפשרויות ההורדה | that button. *Note:* `בפעם הראשונה Chrome יבקש גישה. מאשרים.`
3. ב"מוקטן" או "רק קול": משאירים הכול פתוח | שורת ההתקדמות, running | none. *Note:* `גם את לשונית Moodle שנפתחה.`

**מערכת שעות** (start: `#week`)

`calendar` · **מועדים ביומן Google** · מטלות ומבחנים, גם בטלפון.
1. פותחים "הוספת מועדים ליומן" | תחתית הלשונית מערכת שעות | that line
2. לוחצים "הורדת קובץ ליומן" | רשימת המועדים, ticked | that button. *Note:* `הקובץ לא מתעדכן לבד.`
3. ביומן Google: "הגדרות", ואז "ייבוא וייצוא" | הגדרות יומן Google | "ייבוא וייצוא". **D.** *Note:* `רק בדפדפן במחשב.`
4. בוחרים את הקובץ ולוחצים "ייבוא" | ייבוא ביומן Google | "ייבוא". **D**

**הודעות** (start: `#posts/help`)

`ask` · **בקשת שעת קבלה** · פונים למרצה בלי לחפש את הטופס.
1. בוחרים "עזרה ושעות קבלה" | לשונית הודעות | that filter
2. ליד הקורס לוחצים "בקשת שעת קבלה" | כרטיס הקורס | that button. The buttons exist only under this filter.
3. עורכים את ההודעה ולוחצים "שליחה" | הבקשה לפני השליחה | "שליחה"
4. לוחצים "מעבר לטופס" ובודקים את התשובה | הבקשה אחרי השליחה | that button

### 2. Look

**Block grid**
- Must: group headings in the order above, blocks in the `.cards` grid: three columns at 1440, two at 780, one at 400.
- Must: the whole block is one link to `#help/<slug>`: bold title, one muted line. No arrow, count or "new".
- Must: no small pictures. A shrunken screenshot is unreadable and makes the page long.
- Should: a stripe in the tab's own tone.

**Open guide**
- Must: it replaces the grid. On top `→ לכל המדריכים` (arrow `aria-hidden`), then the title, then the steps exactly as in `Help.tsx`. The title gets the focus.
- Must: Back returns to the grid, with focus on the block that was pressed. An unknown slug shows the grid.
- Should: the line under the title is `מתחילים כאן:` + a link with the tab's name. `yedion` uses מבחנים וציונים; `popup` and `reminders` have none; `notebook` keeps its own line.
- Should: repeat the back link after the last step.

**Links**
- Must: `help.html` opens `dashboard.html#help/notebook`; the link in the download panel goes there too.
- Should: the settings link becomes `כל המדריכים`, to `#help`.

### 3. Pictures

- Must: take them after 0.36.0, which changes the texts on the empty screens.
- Must: one script, invented courses, light mode, 400 px window at double resolution, 612×540, the same red frame as today. If a crop has no room for the button and its context, scroll; do not shrink.
- Must: in `ask`, an invented lecturer, `name@example.com` and `050-0000000`.
- Nice: `loading="lazy"`.

### 4. Not our screens

| Step | What to do |
|---|---|
| Chrome's permission prompts (`yedion` 1, `recording` 2) | No picture, only the note. Button names follow Chrome's language, so don't quote them. |
| `popup` 1 | Drawing marked "איור", with our real icon |
| `yedion` 4 | Drawing until there is a real menu crop without a name or ID. Claude can take it in its own window after the user logs in. |
| `calendar` 3, 4 | Drawing until the user's first import; ask for two crops then |
| `notebook` 3, 4 | As agreed |

Drawings hold only the words we quote and nothing that imitates the site's logo.

### 5. Still to be tried
By the docs, nobody has done these on the real sites yet: handing in by the button, sending a request, importing the calendar file, and a small or sound-only recording by the button. **Must:** correct those guides if the real run differs. The Google Calendar words come from our own text `calGoogle`; I did not check them there.

Skipped: pictures of errors. Not checked: how seven tabs fit (`ux-expert`), and whether the mock can show every state above, mainly `hand-in` 4, `recording` 3 and `ask` 4.
