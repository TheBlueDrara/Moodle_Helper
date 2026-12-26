# Prepare for the Chrome Web Store (after 1.0.0)

Approved by the user on 2026-12-25: prepare only. **Claude never opens the account, uploads or submits.** Those are the user's own steps.

Rules read on 2026-12-25: [publish](https://developer.chrome.com/docs/webstore/publish), [register](https://developer.chrome.com/docs/webstore/register),
[user data](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), [distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution).
Read them again before the work starts; they change.

## Steps
- [ ] **Encryption:** the user data FAQ (question 9) speaks of data "stored at rest using a strong encryption method". Ours is unencrypted in `storage.local`.
      Find out whether that applies to data that never leaves the browser. First, because it could mean code.
- [ ] **Name:** two or three names without "Moodle" in them, which is a trademark; the user picks. "Not connected to Moodle or the college" in the description.
      Then change it everywhere it appears: `extName`, texts, calendar file, README. The IDs inside the calendar file stay, or events are doubled.
- [ ] **Privacy policy**, from the README's privacy section: what is read, saved and sent, to whom, how to delete it, and the "Limited Use" sentence. It needs a
      public address; where it is hosted is the user's choice.
- [ ] **Store texts**, Hebrew: description, the single purpose, a reason for each permission (`storage`, `alarms`, `notifications`, `scripting`, `sidePanel`, and
      access to `*.colman.ac.il`), and the answers for the privacy tab. Local data must be declared too. Say what is sent, each after a press: the contact form and a homework file (0.30.0) with its AI declaration (1.5.0), and class files to Google (0.32.0).
- [ ] **Pictures** from the mock Moodle with invented data only: screenshots and the small store image. Look up the sizes then.
- [ ] **Test instructions** for the reviewers, who can't log in to Colman, with a short video on invented data. **Never the user's login.**
- [ ] **Package check:** the zip holds no personal data, no test code and no remote code; clean install.

## The user's part
- Ask the college whether other students may use it: it loads data from the college's sites and sends forms there.
- Open the developer account (one-time fee; a separate email is advised, the address can't be changed later).
- Choose who may install it. All choices get the same review. Suggested: private with a few classmates first, then unlisted.
- Upload and submit.

## Known risk
It was tried with one student's account only. Other departments may have pages it can't read; the private stage is there to find out.
