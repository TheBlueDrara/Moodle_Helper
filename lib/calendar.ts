/** The calendar (.ics) file: its events from saved data, and its text. */
import { israelDate, israelDay } from './israelTime';
import { groupHomework, type Item } from './moodle/items';
import { knownRoom, type Exam, type Saved } from './yedion/schedule';

export interface CalEvent {
  uid: string;
  /** Our label and the site's text, apart, so the preview can isolate the text. */
  parts: [label: string, text: string][];
  /** ms */
  at: number;
  allDay: boolean;
  /** Exams only; empty when the room is not set. */
  location?: string;
  description: string;
}

interface Sources {
  items?: Item[];
  courses?: { id: number; name: string }[];
  tasksFetchedAt?: number;
  /** The whole saved exam plan: passed exams still count when numbering duplicates. */
  exams?: Saved<Exam>;
  /** Those of them that go in the file. */
  upcoming: Exam[];
  now: number;
}

/** Text from the sites, on one line and without invisible direction characters. */
const clean = (text: string) =>
  text
    .replace(/\p{Bidi_Control}/gu, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();

export function calendarEvents(sources: Sources, t: (key: string) => string) {
  const { items, courses, tasksFetchedAt, exams, upcoming, now } = sources;
  const date = (at: number) =>
    israelDate(at, t('locale'), { dateStyle: 'medium', timeStyle: 'short' });
  const filled = (parts: CalEvent['parts']) => parts.filter(([, text], i) => !i || text);

  const groups = groupHomework(items ?? [], now);
  const tasks: CalEvent[] = [...groups.today, ...groups.week, ...groups.later].map((item) => ({
    uid: `moodle-${item.id}@moodle-helper`,
    parts: filled([
      [t('calDue'), clean(item.title)],
      ['', clean((courses?.find((c) => c.id === item.course.id) ?? item.course).name)],
    ]),
    at: item.at,
    allDay: false,
    description: [
      `${t('calFromMoodle')} ${date(tasksFetchedAt ?? now)}`,
      t('calMayChange'),
      item.url,
    ].join('\n'),
  }));

  // Without the date, so a moved exam keeps its ID.
  const uids = new Map<Exam, string>();
  const seen = new Map<string, number>();
  for (const exam of exams?.items ?? []) {
    const key = encodeURIComponent(`${exam.course}|${exam.type}|${exam.sitting}`);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    uids.set(exam, `exam-${key}${n > 1 ? `-${n}` : ''}@moodle-helper`);
  }

  return {
    tasks,
    overdue: groups.overdue.length > 0,
    exams: upcoming.map((exam): CalEvent => {
      const location = knownRoom(clean(exam.room));
      return {
        uid: uids.get(exam)!,
        parts: filled([
          [t('calExam'), clean(exam.course).replace(/^\d+\s+/, '')],
          [t('nextSitting'), clean(exam.sitting)],
          ['', clean(exam.type)],
        ]),
        at: exam.start,
        allDay: !exam.timed,
        location,
        description: [
          `${t('examAsOf')} ${date(exams!.readAt)}`,
          `${t('examMayChange')} ${t(exam.timed ? 'calNoEnd' : 'calAllDay')}`,
          ...(location ? [] : [t('examNoRoom')]),
        ].join('\n'),
      };
    }),
  };
}

/** The title in the file, from the same parts that the preview shows. */
export const eventTitle = ({ parts }: Pick<CalEvent, 'parts'>) =>
  parts.map((part) => part.filter(Boolean).join(' ')).join(' · ');

const basic = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');
/** `day` counts from 1970, as `israelDay` does. */
const isoDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

export const fileName = (now: number) => `moodle-calendar-${isoDay(israelDay(now))}.ics`;

const escape = (value: string) =>
  value
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\p{Bidi_Control}/gu, '')
    .replace(/\p{Cc}/gu, ' ');

/** Lines of at most 75 bytes, never cutting a character. */
function fold(line: string) {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

export function icsText(events: CalEvent[], now: number): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Moodle Helper//Calendar//EN',
    ...events.flatMap((event) => [
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${basic(now)}`,
      // An end must be later than the start, and no length is known: timed events have none.
      ...(event.allDay
        ? [
            `DTSTART;VALUE=DATE:${isoDay(israelDay(event.at)).replace(/-/g, '')}`,
            `DTEND;VALUE=DATE:${isoDay(israelDay(event.at) + 1).replace(/-/g, '')}`,
          ]
        : [`DTSTART:${basic(event.at)}`]),
      `SUMMARY:${escape(eventTitle(event))}`,
      ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
      `DESCRIPTION:${escape(event.description)}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join('');
}
