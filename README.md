# Moodle Helper (עוזר Moodle)

A Chrome extension for students of the College of Management (המסלול האקדמי המכללה למינהל). It shows open homework from
[Moodle](https://moodle.colman.ac.il), and tests, exams and lessons from מידע-נט, in one place.

It is a personal project and is not connected to the college. The screens are in Hebrew.

## What it does
- **Popup:** open homework sorted by deadline, the next lesson and exam, quick links and your courses. A long list can be filtered by course.
- **Side panel:** a button in the popup keeps the homework list open next to any page. It updates by itself.
- **Dashboard with seven tabs:** homework, messages by topic, tests and grades (with filters for each), course files with search and what was added lately, lesson recordings with links to Moodle and downloads (one lesson, or all of a course one after another), the timetable with Zoom links for Sunday lessons, a calendar of the exams and each semester's week, and help with short guides in pictures. Courses are cards that open on a press, each in its own colour.
- **Changes you can't miss:** a lesson is marked "יש הודעה על שינוי" when a message's title says something about its day (only the title is read), and an exam says when its date, hour or room changed in מידע-נט.
- **Reminders:** before a homework deadline, an exam or the last day to appeal a test (you choose 1, 2, 3, 5 or 7 days; 3 at first), and when a new grade is published in Moodle. Both can be turned off.
- **Handing in one file:** from a homework row, only when you press "הגשת הקובץ". "הוגש" is said only when Moodle's own page shows it. Moodle's own simple questions (a choice, a list, a tick, a short or long text) and the submission statement are answered there, with Moodle's words; nothing is chosen for you, and the answers are not saved. The college's AI declaration and originality tick are filled in there too and sent before the file; a declaration form the extension does not know is filled in on Moodle. Anything unusual (typed text, a group, a time limit, a question that depends on another, an earlier submission) is left to Moodle.
- **Final course grades:** from מידע-נט, in each course's card on the tests and grades tab, when you press "טעינת ציוני הקורס". Shown as the college wrote them, never an average.
- **Your own tasks:** a title, a course and a date, listed, counted and announced with the homework, and always marked as yours.
- **Study pack:** star course files to keep them at the top of their course, each with a short note.
- **Calendar file:** deadlines and exams as an `.ics` file for any calendar.
- **Dark mode:** as the computer, on or off, chosen in the settings.
- **שעת קבלה:** fills in the college's own form for asking a lecturer for a session, and shows the lecturer, your email and phones, and the message to edit. It is sent only when you press "שליחה" (or send it on the form yourself). "מייל למרצה" opens the same form empty. The button "שעת קבלה ומייל למרצה" at the top of the dashboard leads there.

The extension sends two things only, each after your press: a file you hand in (with your answers and declaration), and this form.

## Install
You need Google Chrome 123 or newer on a computer.

1. Unzip `moodle-helper-<version>-chrome.zip` into a folder you will keep. Chrome loads the extension from there every time.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the folder.
4. The settings page opens. Press **שמירה ואישור גישה** and allow access to Moodle.
5. Log in to Moodle as usual, then click the extension's icon.
6. To see tests, grades, exams and lessons, press **חיבור מידע-נט** in the dashboard or the settings. Then open those pages in מידע-נט once: the extension saves
   what they show.

**To update:** replace the files in the same folder and press the reload arrow on the extension's card. Your settings stay.

## Class files and NotebookLM
1. In the course files tab, open a course and press **הורדת קבצים**.
2. Tick files and folders. Several of them download as one ZIP, in `Moodle Helper/`; a single file is saved as it is. Chrome asks once to let the extension manage downloads.
3. For NotebookLM, which does not take a ZIP, choose **קבצים נפרדים**: the files land in `Moodle Helper/<course>/`, and **הצגת התיקייה** opens it. Every type is saved; the result marks those NotebookLM does not take (Excel, for example, or over 200 MB).
4. In [NotebookLM](https://notebook.google.com/), open a notebook, press **הוספת מקורות** and drag the files in, or choose them with **העלאת מקור**.

The extension does not connect to NotebookLM or to Google, and does not know what you added. The help tab of the dashboard has a short guide for it, linked from the panel. If Chrome's "Ask where to save each file" is on, Chrome may ask for every file.

## Permissions
| Chrome permission | Why |
|---|---|
| Access to your Moodle address | Reads your courses, homework, grades and message titles with your normal login. Asked for on the settings page |
| Access to `wwwi.colman.ac.il` (optional) | Reads tests, exams and lessons on the מידע-נט pages that you, or a button you press, open. Asked for only when you connect it |
| Access to `colmanstreaming.openapp.co.il` (optional) | Saves a lesson's video, a smaller copy of it (under 200 MB, in parts for a very long lesson) or only its sound, only after a press. Asked for at the first download |
| `declarativeNetRequestWithHostAccess` | Gives a downloaded video its name, or lets Moodle's own video page read it for the smaller copy and the sound, by changing the headers of the video server's answer |
| `downloads` (optional) | Saves the class files you tick together in one folder, and shows that folder. Asked for at the first such download |
| `storage` | Keeps your settings and the last loaded data on this computer |
| `alarms` | Checks Moodle every 30 minutes, or as often as you choose |
| `notifications` | Shows the reminders |
| `sidePanel` | Shows the homework list in Chrome's side panel |
| `scripting` | Reads the מידע-נט pages and fills in the message to a lecturer |

The extension can only ever ask for addresses that end in `colman.ac.il`, and for the college's video server, and Chrome gives it only the ones you approve.

The smaller copy and the sound are made on this computer with [Mediabunny](https://mediabunny.dev) (MPL-2.0), unchanged, inside the Moodle tab. Nothing is uploaded.

## Privacy
- **Your data stays in your browser.** There is no server, no analytics and no tracking. The extension talks only to Moodle, מידע-נט and, when you download a recording, the college's video server.
- **It never sees your password.** It uses the login you already have in Chrome, and it does not keep that login alive.
- **What is saved on this computer:** course names, homework, grades, message titles, file names, your study packs and notes, lessons, the week of each semester, exams and tests, final course grades (semester, course name, kind, sitting, grade and last appeal date), and the tasks you write yourself. The data is not encrypted, so anyone who
  uses your Chrome profile can see it.
- **Messages are never opened,** because lecturers sometimes post other students' grades in them. Only their titles are read.
- **Class files for NotebookLM** are only saved to your computer. The extension sends them nowhere; adding them to NotebookLM is your own step, and Google then keeps them.
- **A file you hand in** goes only to your Moodle, only after your press, and is not saved by the extension. The same for your answers to Moodle's questions and for your AI declaration.
- **The answer sheet of a test** is read on your computer. Only your own result is saved.
- **To delete it:** "ניתוק ומחיקה" in the settings deletes the מידע-נט data. Removing the extension deletes everything, your notes and your own tasks too.

## Good to know
- Dates from מידע-נט are as old as your last visit to that page. Always check exam times on the official site.
- A calculated test score or needed grade is an estimate, not an official grade.
- Reminders work only while Chrome is open.

## Development
Node 22.13 or newer (not 23 or 25).

```
npm install
npm run dev          # development build, reloads on changes
npm run build        # production build in .output/chrome-mv3
npm run zip          # zip file in .output/
npm run compile && npm run lint && npm test && npm run format:check
npm run test:e2e     # real Chromium against a mock Moodle (first: npx playwright install chromium --no-shell)
# The help pictures (public/help), after `npx wxt build --mode e2e`; NOTEBOOK=1 remakes the NotebookLM guide's too:
npx playwright test -c tools/helpPictures.config.ts
```

Built with [WXT](https://wxt.dev), TypeScript and Preact. Start with [docs/HANDOFF.md](docs/HANDOFF.md).

What each version added: [docs/CHANGELOG.md](docs/CHANGELOG.md).

## License
Open source under the [MIT license](LICENSE). It includes Preact and zod (MIT) and Mediabunny (MPL-2.0); their notices are in [public/licenses.txt](public/licenses.txt).
