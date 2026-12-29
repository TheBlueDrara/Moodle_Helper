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

## 3. Why sound only sometimes stops at 100%

Seen twice in tests on 2026-12-27, on a busy computer, never on the real site. Since 1.9.1 such a job is started again by itself, once. **The cause is still not known.** What was tried is in [VIDEO.md](VIDEO.md), "When it goes silent". Look again only if it is seen again.

## 4. Next version: restyle everything by the 30 style rules

**Approved by the user (2026-12-29), from before and after pictures.** All four: neutral tabs, without the folder
colours of D8; plain cards, without the course tint of D8; two course colours (3 and 9) a little darker in light mode;
one page width (80rem) everywhere, settings in two columns. Built on `feature/restyle` as 2.0.0, waits for the user's yes.

User, 2026-12-29: "in the next version restyle everything according to this rules". The rules are in [ux-expert.md](../.claude/agents/ux-expert.md), "Style rules".

- **All screens:** popup, side panel, the dashboard's tabs, settings, help, versions. Nothing about what they do changes.
- **Order:** `ux-expert` checks today's screens against the rules, the user sees a picture of the new look, then the shared styles (`components/base.css`), then screen by screen. New help pictures at the end (`tools/helpPictures.config.ts`).
- **Already seen in the code** (a first search, not the full check):
  - Coloured strips at the side of cards and notes: `base.css` 289 and 373, `dashboard/style.css` 64, 576, 1276 and 2445.
  - Signs used as icons (✓ ✎ ★ ☆) and 🎉 in the popup's empty state: a real icon set, inside the extension, no web font.
  - Four text sizes (`--fs-s` to `--fs-xl`): two or three.
- **Course colours** (user, 2026-12-29: "remove the strip, keep a small color mark"): no strip at the side of a card. Each course keeps its own colour (D8) as a small mark beside its name, the same in every tab.
- **Stays:** warnings about old, missing or unchecked data, also when text is cut.
