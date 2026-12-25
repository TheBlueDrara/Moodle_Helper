# The college's declaration at hand-in (1.4.0)

User, 2026-12-25: "when we send a file it also asks if we used AI we need to choose no, and than write our name in one of the fields". Pictures of the real form came on 2026-12-26.

## What the real page does (read 2026-12-26, nothing filled or saved)

- `div.declaration-form form` stands before Moodle's own form. It belongs to the add-on `local_declaration`. Fields: `ai_assistance` (select, **"כן" is preselected**), `ai_purposes[]` and `ai_tools_used[]` (several answers, each with a hidden field of the same name without brackets), `other_use`, `other_ai_tool`, `studentname` (textarea, the only `aria-required`), a date as text, `id`, `sesskey`, `_qf__local_declaration_local_declaration_options_form`. A script adds `cmid`.
- `initFormDependencies`: `{"ai_assistance":{"eq":[[["ai_purposes[]","other_use","ai_tools_used[]","other_ai_tool"]]]}}`: these four are disabled when the answer is "no".
- On save, the page's script sends the declaration first, by Moodle's `core_form_dynamic_form` (`form`: `local_declaration\\local\\declaration_options_form`, `formdata`: the fields), and only when that succeeds the submission form.
- `#originality-checkbox` (add-on `plagiarism_originality`): without the tick the page refuses to save. With it, the submission form gets `originality-checkbox-form=true`.

## Rules

- Nothing is chosen beforehand, also not Moodle's "כן". The student answers for themselves at each hand-in; answers are never saved or logged.
- Moodle's own words, the whole originality text with its link.
- The declaration is sent only after the press on "הגשת הקובץ", before the save. If it is refused or unclear, the file is not handed in.
- Any other form, field or rule than these leads to Moodle, as in 1.3.2.
