# Exam dates in the calendar (0.26.0)

Asked by the user on 2026-12-25: "add to the plan to build a tab for test dates in the calendar to see which tests are when".

## What is meant

A second view in מערכת שעות, beside the week of lessons: a calendar with every exam on its day, so that the user sees at a glance which exam is when and how much time lies between two of them.

## What exists

- `exams` in `storage.local`, read from "תוכנית בחינות והגשות" in מידע-נט: course, type, sitting, day, hour, room, and `was` when something changed. No new permission and no new reading is needed.
- מבחנים וציונים already lists the exams (`#tests/exams`), with the button that loads the dates and the marks for changes.
- The days filter (0.25.0) comes first; this view should use the same line.

## Rules that stay

- Nothing repeated (user): decide whether the list in מבחנים וציונים stays as the place for details and files, and the calendar only shows days and links there, or whether the exams move.
- Every course has its colour. The late sitting (מועד ב) must look different from the first one.
- Dates that are old or could not be read say so. Exams without a date are listed, never dropped.

## Open, for `ux-expert`

A month grid or a line of weeks (the exam period is about six weeks); the size at 400 px; whether homework deadlines appear there too; the address (`#week/exams`); what a click does.
