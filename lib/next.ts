/** What the "What's next?" card shows. */
import { israelDay } from './israelTime';
import { groupHomework, type Item } from './moodle/items';
import { isMarathon, marathonDate } from './moodle/marathons';
import type { Tracker } from './moodle/tracker';
import type { Exam, Lesson, Saved } from './yedion/schedule';

const DAY = 86_400_000;

interface Sources {
  lessons?: Saved<Lesson>;
  exams?: Saved<Exam>;
  items?: Item[];
  courses?: Tracker['courses'];
}

export function chooseNext({ lessons, exams, items, courses }: Sources, now: number) {
  const today = israelDay(now);
  const state = (saved: Saved<unknown>, upcoming: unknown[], oldAfter: number) => ({
    past: saved.items.length > 0 && !upcoming.length,
    old: upcoming.length > 0 && now - saved.readAt > oldAfter * DAY,
  });

  const ahead = (lessons?.items ?? []).filter((l) => l.end > now).sort((a, b) => a.start - b.start);
  const onNearestDay = (l: Lesson) => israelDay(l.start) === israelDay(ahead[0]!.start);
  const dates = (exams?.items ?? [])
    .filter((e) => israelDay(e.start) >= today)
    .sort((a, b) => a.start - b.start);

  const groups = groupHomework(items ?? [], now);

  const marathons = (courses ?? [])
    .flatMap((course) =>
      (course.posts ?? [])
        .filter((p) => isMarathon(p.title))
        .map((p) => ({ ...p, date: marathonDate(p.title, p.at), course })),
    )
    .filter((m) =>
      m.date === undefined
        ? m.at === undefined || today - israelDay(m.at) <= 30
        : israelDay(m.date) >= today,
    )
    // Dated ones soonest first, then the others, newest post first.
    .sort((a, b) => (a.date ?? Infinity) - (b.date ?? Infinity) || (b.at ?? 0) - (a.at ?? 0));

  return {
    lessons: lessons && {
      next: ahead.filter(onNearestDay),
      more: ahead.filter((l) => !onNearestDay(l)),
      ...state(lessons, ahead, 7),
    },
    exams: exams && { next: dates[0], more: dates.slice(1), ...state(exams, dates, 30) },
    task: [...groups.today, ...groups.week, ...groups.later][0],
    overdue: groups.overdue,
    marathons,
  };
}
