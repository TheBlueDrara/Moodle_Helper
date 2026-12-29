# D7, second part: sending with one press, and "פניה למרצה" (0.20.0)

User's decision, 2026-12-24: build both. Guidance by `ux-expert`, plan by the main session.

## Rules that must hold

- Only a press on "שליחה" sends, once per opened form, to the one lecturer on the form. No retry, nothing in the background, no list of lecturers.
- Before the press on "ביצוע" everything is compared with what the panel showed. Any difference: nothing is sent.
- The extension never says "sent". It says that it pressed, and shows the site's own answer. The site's answer was seen at the first real request, below.
- Lecturer, email, phones and `CourseCode` live in memory only: never saved, logged or put in an address.
- Claude never presses "שליחה" or "ביצוע" on the real form. Only the mock proves the sending; the user does the first real one.

## The real form (looked at 2026-12-24, nothing typed or sent)

Heading "פניה למרצה". Lecturer: `select#R1C6`, one option, already chosen. Phones `#R1C1` (empty) and `#R1C2` (filled in), email `#R1C3` (filled in),
message `textarea#R1C4` (class `_must`) behind TinyMCE. One `button` "ביצוע" in the same `form` (`type="button"`, no data attributes). No subject field was seen.

## Flow

1. "בקשת שעת קבלה": as today, the dashboard opens the form in a new tab by a POST. The press gets a random ID that goes along in the pending text (`storage.session`).
   The dashboard then puts itself in front again.
2. The page script fills in the message, as today. Then it sends `{ askReady: { id, result, lecturer, email, phones } }`. Only the dashboard with that ID listens, and it takes the
   tab ID from the sender.
3. The panel under the course shows: to whom, the email, the phones, and the message in an editable textarea. "שליחה" and "ביטול".
4. "שליחה": lock first, then
   - in the page's own world: the editor still has exactly the text we put there, else stop. Write the edited text, `save()`, read it back, compare.
   - in the page script (`{ askSend: { id, lecturer, email, phones } }`): same page load, same ID, heading there, same lecturer, email and phones, exactly one "ביצוע" in the message's form,
     not pressed before. Then answer `true` and click.
   - save the date under a new key (`askSent`), and bring the form's tab to the front.
5. "ביטול" closes the form's tab, if it is still that form.
6. No ready message within 12 seconds: the form's tab comes to the front for the login. After a login the college may not open the form, so the text says to press again.

"פניה למרצה" opens the same form with no pending text: an older pending text is removed first. It saves no date and shows no panel, only the existing errors.

## Texts

| Where | Text |
|---|---|
| Title | בקשת שעת קבלה: עדיין לא נשלחה |
| Labels | אל: / התשובה תגיע אל: / טלפון: / ההודעה: |
| Buttons | שליחה / ביטול / מעבר לטופס |
| Preparing | מכינים את הטופס במידע-נט. עוד לא נשלח כלום. |
| Pressed | לחצנו על "ביצוע" בטופס. אי אפשר לדעת מכאן אם הבקשה נשלחה: צריך לבדוק בלשונית של הטופס. |
| Pressed, no answer from the tab | לא ברור אם הבקשה נשלחה. צריך לבדוק בלשונית של הטופס לפני ששולחים שוב. |
| Different or closed, before the press | לא שלחנו: הטופס השתנה או נסגר. (+ מעבר לטופס if open, + העתקת ההודעה) |
| Login | צריך להתחבר בלשונית שנפתחה, ואז ללחוץ כאן שוב. |
| Asked before | כבר לחצת על "שליחה" לקורס הזה ב-‹date›. |
| Empty message | צריך לכתוב הודעה. |
| No email | בטופס אין כתובת אימייל לתשובה. צריך להוסיף אותה בטופס ולשלוח משם. (+ מעבר לטופס, no "שליחה") |
| No lecturer | בטופס לא מופיע שם מרצה, ולכן אי אפשר לשלוח מכאן. (+ מעבר לטופס, no "שליחה") |

## Screen

- Both buttons only under the topic עזרה ושעות קבלה, as today. "בקשת שעת קבלה" stays as it is; "פניה למרצה" is quiet, after it, and wraps in a narrow window.
- Under the course name only the date of the last "שליחה". The old "form opened" dates are no longer shown.
- One panel at a time. Another course's button, while a panel is open, moves the focus to the open panel.
- The edited text is kept in `useAsk`, so another tab or topic does not lose it.
- "שליחה" is `type="button"`, outside any `form`; Enter in the textarea is a new line; the second click of a double click is ignored. After a press it is gone.
- The panel is outside `role="status"`; only the short lines are in it. When ready, focus goes to the title (never to "שליחה"), and only if it was still on the pressed button.
  After sending: to the result line. After "ביטול": to the course's button. Escape does nothing.

## Around it

- `disconnectYedion()` in `lib/yedion/yedionAccess.ts` also deletes `askSent`: the text beside "ניתוק ומחיקה" promises it. It keeps deleting the old `asked`. With a test.
- README: "You check it and send it yourself" and "never sends messages" are no longer true. Say that it sends only this form, only after a press on "שליחה".

## Tests

The mock counts what it is sent (`sent`). Must be proven: nothing is sent without "שליחה"; exactly one after it, with the edited text; a double click sends one; nothing when the lecturer, email,
phone or text changed, the tab moved on or was closed; "פניה למרצה" leaves the box empty, also with an older pending text; nothing personal in `storage`.

## After the review (`ux-expert`, 2026-12-24, 21:47)

The rules of sending did not change. These replace the texts and places above:

- While sending, and in every case that cannot be sent from here, the title no longer says "עדיין לא נשלחה".
- After the press the doubt comes first, in the notice style, with "מעבר לטופס" while the tab exists. The same when the answer is unclear.
- The date under the course says that it is not known whether the earlier request was sent. Hidden while the panel says the same.
- The note on the form goes away after the user's own "ביצוע", and says that there are two ways to send and only one may be used.
- A panel that cannot send has "סגירה", which leaves the form's tab open: the student may be typing there.
- Both buttons stand together, also at 400 px.

## The site's real answer (user, 2026-12-25, 1.3.1)

After "שליחה" the form's tab shows a window with a green tick: "פנייתך הועברה למרצה : ‹name›", "רוצה לעקוב אחר הטיפול בפנייתך? - מספר פנייה למעקב ‹number›", "בתאריך : ‹date› בשעה : ‹time›", and a button "סגור".

The extension does not read it: it still says that it is not known whether the request was sent. Reading only the words "פנייתך הועברה למרצה" would let it say so. An idea, not approved.

## "Only one word arrived" (user, 2026-12-29, open)

The user says that a lecturer got only the word "מסר". It is not in our code, nor in the form's page and scripts.

- **How the form really sends:** "ביצוע" is `#submit_button`. The page's own script checks the box, then submits the whole form with `PRGNAME=Send_TO_MAZKERUT`; the message goes as `R1C4`, as HTML.
- **Tried on 2026-12-29** in an offline copy of the real page, with the real editor and scripts, and nothing sent to the college: our code sends the whole message, as offered and as edited. An empty box is refused by the page.
- **The only difference from typing by hand** was one paragraph with `<br>`, where typing gives a `<p>` for each line. Since 1.9.2 (user: "make it send exactly like typed by hand") ours is the same. Whether the college's server minded is not known.
- "מעקב אחרי פניות" does not list requests to lecturers.
- **Needed:** what exactly the lecturer saw, and how it was sent.
