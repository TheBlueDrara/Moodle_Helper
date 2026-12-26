# The college's declaration at hand-in (1.5.0)

User, 2026-12-25: "when we send a file it also asks if we used AI we need to choose no, and than write our name in one of the fields". Pictures of the real form came on 2026-12-26.

## What the real page does (read 2026-12-26, nothing filled or saved)

- `div.declaration-form form` stands before Moodle's own form. It belongs to the add-on `local_declaration`. Fields: `ai_assistance` (select, **"כן" is preselected**), `ai_purposes[]` and `ai_tools_used[]` (several answers, each with a hidden field of the same name without brackets), `other_use`, `other_ai_tool`, `studentname` (textarea, the only `aria-required`), a date as text, `id`, `sesskey`, `_qf__local_declaration_local_declaration_options_form`. A script adds `cmid`.
- `initFormDependencies`: `{"ai_assistance":{"eq":[[["ai_purposes[]","other_use","ai_tools_used[]","other_ai_tool"]]]}}`: these four are disabled when the answer is "no".
- On save, the page's script sends the declaration first, by Moodle's `core_form_dynamic_form` (`form`: `local_declaration\\local\\declaration_options_form`, `formdata`: the fields), and only when that succeeds the submission form.
- `#originality-checkbox` (add-on `plagiarism_originality`): without the tick the page refuses to save. With it, the submission form gets `originality-checkbox-form=true`.

- Read again as the extension gets it (26 December, before any script ran): the same fields, outside Moodle's form, and either add-on can stand alone. Ticking the originality box adds its hidden field to both forms.

## Rules

- Nothing is chosen beforehand, also not Moodle's "כן". The student answers for themselves at each hand-in; answers are never saved or logged.
- Moodle's own words, the whole originality text with its link.
- The declaration is sent only after the press on "הגשת הקובץ", before the save. If it is refused or unclear, the file is not handed in.
- Any other form, field or rule than these leads to Moodle, as in 1.3.2.

## Screen (`ux-expert`, 2026-12-26)

- **Order:** `h4` `הצהרה לפני הגשת מטלה`; AI yes/no; the four dependent fields; name; originality last. Standard questions follow under `שאלות של Moodle`, only when there are any.
- **Yes/no:** the radio `fieldset`, nothing chosen, required. "לא" or no answer: the four fields are not shown and not sent. Back to "כן" restores them.
- **Purposes, tools:** `fieldset`, Moodle's label as `legend` with `(לא חובה)`, checkboxes in Moodle's order with "אחר" last, `.opts` as a grid `repeat(auto-fill, minmax(12rem, 1fr))`. The "other" text shows under its list only when "אחר" is ticked; unticked it is sent empty.
- **Name:** one-line input, filled in from Moodle with the `handNamed` line, required.
- **Originality:** never folded. The first sentences are normal text above the tick, `max-inline-size: 65ch`; the last, with its link, is the tick's label (`aria-describedby`).
- **Above the button:** `ההצהרה שלמעלה תישלח ל-Moodle בשמך, לפני הקובץ.` While sending, no cancel: `שולחים את ההצהרה. את השלב הזה אי אפשר לבטל.`

| Case | Text | Buttons |
|---|---|---|
| Refused | `Moodle לא קיבל את ההצהרה. הקובץ לא הוגש.` + `handAnswer` | חזרה להצהרה, פתיחת המטלה ב-Moodle, ביטול |
| Unclear | `לא ידוע אם ההצהרה נקלטה ב-Moodle. הקובץ לא הוגש.` | פתיחת המטלה ב-Moodle (primary), חזרה להצהרה, ביטול |
| Sent, save unclear | `ההצהרה נשלחה, אבל לא ידוע אם הקובץ הוגש. צריך לבדוק ב-Moodle לפני שמגישים שוב.` | as `unknown` today |

A retry only goes back to the panel, with answers and file kept; sending needs a new press.
