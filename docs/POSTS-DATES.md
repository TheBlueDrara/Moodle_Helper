# Filter the messages by date (0.19.0)

User's request, 2026-12-24: "last 7 days, last 14 days, more than a month, last 3 days or specific dates". Guidance by `ux-expert`. Only in הודעות.

- **Control:** one native `select` in its own line under the topic chips, looks like the popup's course filter but not full width. Label `פורסמו:`.
  Options: `בכל זמן`, `ב-3 הימים האחרונים`, `ב-7 הימים האחרונים`, `ב-14 הימים האחרונים`, `לפני יותר מחודש` (over 30 days), `בתאריכים מסוימים`.
- **Days** are Israel days by the publish date. "Last 3 days" is today and the two days before it.
- **Specific dates:** two native date fields after the select, `מתאריך` and `עד תאריך`, both days included. Empty means no limit; both empty shows everything.
  If "from" is later, they are swapped. The line below writes the range with month names, because Chrome shows the fields in its own language.
- **Never lost in 3, 7 and 14:** events today or ahead, messages that were new since the page loaded, and messages without a date.
  "More than a month" and specific dates go strictly by the publish date.
- **Line while filtering:** muted `לא מוצגות לפי התאריך: 31`, counted within the topic, and a button `הצגת כל התאריכים` that returns the focus to the select.
  If a hidden one is new, ahead or without a date: a notice, with `כולל הודעות חדשות, אירועים קרובים או הודעות בלי תאריך.`
- **Lists:** no "older" fold while filtering. Courses with nothing in the range are hidden, except under עזרה ושעות קבלה, where they keep their button and say
  `אין הודעות בתאריכים האלה.` The empty box says the same.
- **Follows the date:** the numbers on the topic chips. **Does not:** the "new" count on the tab, "no messages in these courses", and the "not checked" warnings.
- **Memory:** not saved and not in the address. It survives a change of topic or tab; a reload starts at `בכל זמן`, so nothing stays hidden by a forgotten filter.
