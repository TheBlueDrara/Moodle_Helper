# Planned features

What the user wants next. **Nothing here is being built:** an item starts only when the user says so, then moves to [BACKLOG.md](BACKLOG.md). Add new wishes here and take out what is done or dropped.

## 1. Customise the class fields

User, 2026-12-27: "an option to customise the class fields".

- **Not clear yet, ask before planning:** which fields. It could be what a course shows (its own short name, its colour, its place in the list, hidden or not) or which details a lesson shows (room, lecturer, Zoom, time).
- Today: colours are given by the extension (`lib/courseColor.ts`), and names come from Moodle.

## 2. Use less memory

User, 2026-12-27: "see if the extention eats too much ram and much it more efficent".

Measured on 2026-12-27 with 1.8.0, real saved course data, no network, Chromium on Linux. Memory of the extension's own process:

| State | MB |
| --- | --- |
| Only in the background | 57 |
| Popup open | 75 |
| Full page open | 90 |
| Full page, after going through every tab seven times | 112 |
| 40 seconds after closing the page | 76 |

- **Not too much:** the page's own data is 5 to 7 MB; most of the rest is what Chrome needs for any page. An idle page used 26 ms of processor time in 15 seconds. The page's data grew only from 6.9 to 7.3 MB in six more rounds, so no clear leak.
- **Probably the heavy part, not measured:** making a recording smaller. From the code, the finished file (up to 200 MB) is held in memory, and copied once more when it is saved.
- **To do:** measure that and a refresh with a login. If it is high, write the file to disk while it is made. Leave the rest alone.

## 3. Sound only sometimes stops at 100%

Found in tests, 2026-12-27: seen twice in about 25 test runs, on a busy computer, never on the real site. The script in the video tab sends no end and Chrome gets no file; after a minute the bar says it failed and offers another try. Find where the conversion stops, then fix it. The smaller copy may have it too.

## 4. Long recordings in parts: give it to the user and try it

User, 2026-12-28: still gets "ההקלטה ארוכה מדי להקטנה עד 200 MB", "it did not slice it up".

- **Why:** their Chrome had 1.8.0. The slicing is 1.9.0, on `feature/split-long-recordings`, built into `.output/chrome-mv3` on 2026-12-29. In 1.9.0 this message no longer exists.
- **To do:** the user reloads and tries this same recording. Check that all parts came, that each is under 200 MB, and that sound and picture match in part 2.

## 5. Next version: restyle everything by the 30 style rules

User, 2026-12-29: "in the next version restyle everything according to this rules". The rules are in [ux-expert.md](../.claude/agents/ux-expert.md), "Style rules".

- **All screens:** popup, side panel, the dashboard's tabs, settings, help, versions. Nothing about what they do changes.
- **Order:** `ux-expert` checks today's screens against the rules, the user sees a picture of the new look, then the shared styles (`components/base.css`), then screen by screen. New help pictures at the end (`tools/helpPictures.config.ts`).
- **Already seen in the code** (a first search, not the full check):
  - Coloured strips at the side of cards and notes: `base.css` 289 and 373, `dashboard/style.css` 64, 576, 1276 and 2445.
  - Signs used as icons (✓ ✎ ★ ☆) and 🎉 in the popup's empty state: a real icon set, inside the extension, no web font.
  - Four text sizes (`--fs-s` to `--fs-xl`): two or three.
- **Ask the user first:** the strip shows each course's own colour (D8, approved 2026-12-24). Rules 9 and 11 take away the strip, and maybe the colours. Suggestion: no strip, keep the colour as a small mark beside the course's name, because it tells courses apart.
- **Stays:** warnings about old, missing or unchecked data, also when text is cut.
