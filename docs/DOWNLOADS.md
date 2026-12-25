# Download class files: one ZIP, and folders too (0.35.0)

Asked by the user on 2026-12-25, after "the download and drag works": "i want to download multiple files as zipped up and not many single files, also if there is a directories i want to be able to download what is inside that directory", and a help page that is shorter and more visual, with real NotebookLM screenshots.

## Seen on the real site (2026-12-25)

- The nine courses have 94 files (`resource`) and 17 folders (`folder`). No folder has a completion setting.
- `/mod/folder/view.php?id=…` answers 200 and lists every file as a link: `/pluginfile.php/<context>/mod_folder/content/<revision>/<path in the folder>?forcedownload=1`. Names are percent-encoded. The four folders looked at hold one PDF and one XLSX each, without folders inside.
- Moodle sends no size beforehand.

## Plan (main session)

1. **Several files become one ZIP**, `Moodle Helper/<course>.zip`. That is the default. Chrome saves once, so a Chrome that asks where to save asks once.
2. **NotebookLM does not take a ZIP.** The second choice stays what works today: loose files in one folder, ready to drag. One choice in the panel, not saved.
3. **One single file** is saved as it is, never in a ZIP.
4. **Folders** can be ticked like files. What is inside is read only at the download. In the ZIP a folder stays a folder, with the folders inside it. As loose files: flat, `<folder> – <file>`, so that one drag takes everything.
5. **In a ZIP every type is allowed**, Excel too, and there is no limit of 200 MB for one file. The limits of NotebookLM hold only for loose files. The whole ZIP stays under 4 GB (the plain ZIP format), else the rest is reported as not downloaded.
6. **The ZIP** is written by our own small code: stored without compression (PDF, DOCX and PPTX are compressed already), names in UTF-8. No new library.
7. **A file that fails** is left out and named at the end; the ZIP holds the rest. "עצירה" saves nothing in ZIP mode. Two entries never get the same name.
8. Everything else stays as in [NOTEBOOK.md](NOTEBOOK.md): only `/pluginfile.php/` on Moodle's own origin, one at a time, paused when the login is gone.
