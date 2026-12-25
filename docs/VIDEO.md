# A tab for the recordings, with download (0.28.0)

The user on 2026-12-25: "add to the plan video download helper extension features, meaning a click button to download the video and audio in a specific quality so I can use the video, do that".

And at 08:37: "also add an option to go to the zoom recording of a specific class. I want a new tab for all the recordings".

## What is meant

A sixth tab, הקלטות: the courses as cards (0.26.0), and in each its recordings, newest first, one per line: date, name, length. A press goes to the Zoom recording of that lesson. Moodle's own course videos are in the same list.

One press beside a video of a course: choose a quality, or only the sound, and Chrome saves the file. For the user's own studying, from courses they are enrolled in.

## What is known

- Six of nine courses have "course videos" in Moodle itself: `/blocks/video/videoslist.php?courseid=` (name, length, owner, date; 10 per page). See [FEATURES.md](FEATURES.md).
- 13 Zoom activities; their recordings are on `/mod/zoom/recordings.php?id=` as links to Zoom, with a viewing password.
- A few links go to other sites. Course 1040 has short clips inside text pages, which the extension must not open, because Moodle marks them as done.

## Limits

- Only the videos that the college's site itself serves to the logged-in student. No protection (DRM) is removed, and a video whose owner switched downloading off is not taken another way: it gets a link only.
- The extension may ask for access to `*.colman.ac.il` only (user's decision). Zoom, YouTube and others would need more access: they stay links, unless the user decides otherwise.
- `downloads` would be a new permission. Decide only when it is known that a plain link is not enough.
- Only on a press, one at a time, nothing in the background. No video address is saved, because it can hold a personal key.

## To find out first, look only

What a video page plays (one MP4 file, or a stream in pieces), from which address, which qualities really exist, whether there is a separate sound track, whether the site has its own download button, and the size of an hour.
Without a separate sound track, "only the sound" means taking it out of the video in the browser, which is much more work.
