# Security and privacy check (2026-12-25, 1.1.0)

User: "do a run to check cyber security and data security that everything is safe, and data does not leak somehow, and the security standards are applied".

## How it was checked

Read in full: the Moodle client, handing in, the contact form, class file and recording downloads, the worker, the injected scripts, settings. Searched the whole code, the built files and all of git's history. A browser test tries to send data out.

## Where data goes

| Data | Where |
|---|---|
| Homework, messages' titles, files, grades, lessons, exams, own tasks, settings | This computer only, in Chrome's extension storage (`storage.local`) |
| Moodle's session key | Memory only (`storage.session`), gone when Chrome closes. Content scripts can't read it |
| Password | Never seen, asked for or stored |
| A file handed in, the answers, the text to a lecturer | Only to the college, only after the student's press. Never saved or logged |
| The code in the contact form (can hold an ID number) | Passed straight on to the college's form. Never saved or logged |

Requests go to `*.colman.ac.il` only. Recordings come from `colmanstreaming.openapp.co.il`, asked for by Moodle's own page. No telemetry, no third party, no remote code.

## What holds

- **Permissions:** each site is asked for only when the student connects it. No access to other sites, history or tabs' addresses.
- **Text from the sites** is always shown as text. No `innerHTML` writing, no `eval`. Links are accepted only under the Moodle address.
- **Files:** names are cleaned, so a ZIP can't write outside its folder.
- **Sending:** once, after a press, and only if the form is still the one shown. The student's identity is compared before a hand-in.
- **Outside access:** no page or other extension can load our files or send messages to the extension.
- **Packages:** `npm audit --omit=dev` finds nothing in what is shipped. Versions are locked.
- **Git:** no password, key, session or raw capture in any commit.

## Fixed in 1.1.0

1. **Chrome enforces where data may go.** A content security policy: pages and the worker connect only to `*.colman.ac.il`, forms go only to `*.colman.ac.il` too (until 1.3.1 to one address, which broke the contact form: the college redirects it through its login server), no outside scripts, no framing. A browser test proves the refusal from a page and from the worker.
2. **The worker answers only the extension's own pages.** Before, the script inside a מידע-נט page could also ask it to fetch, and get the contact form's code. Only the one message that script needs is left.
3. **Disconnecting מידע-נט** now also deletes the names of exams and tests in the list of sent reminders.
4. CI fails on a known hole in a shipped package.

## Done in 1.2.0

- **S10: build tools.** The Preact build plugin is gone. `npm audit` still lists holes in WXT's own helpers (`linkedom`, `htmlparser2`, `domutils`). They only read our own files while building and are not shipped; they go when WXT updates.

## Known and accepted

The user, 2026-12-25: "this is ok to leave like that", about the first three.

- **No single button deletes everything** (was S8). מידע-נט has its own; the rest goes when the extension is removed.
- **Another student on the same Chrome profile** can see the saved data (was S9).
- Saved data is not encrypted: whoever can use this Chrome profile can read it, as with any browser data. Lock the computer.
- `tools/browser.mjs` (for development only) opens a control port that programs on the same computer can use. Close that window after a check.

## No personal details in the repository

User, 2026-12-25: "the repo should not hold any personal details of any kind, not my email or names of people, do remove it from history".

- **Removed from all of git's history:** the author's name and e-mail on every commit, a lecturer's name in two old commits, and a computer user name in a path. Every commit got a new number; dates and titles are the same.
- **Compared with everything git holds:** the names, phone numbers, ID numbers, e-mail addresses and course titles in the private captures and in the extension's saved data. Nothing is left. The help pictures, old ones too, show invented names only.
- **From now on:** commits in this repository are made as "Moodle Helper authors" with an invented address (`git config --local`). Examples use invented names and `example.com`.
