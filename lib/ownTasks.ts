/** The student's own tasks (docs/OWN-TASKS.md). They stay in this browser. */
import { clean } from './calendar';
import { israelDate, israelDay, israelTime } from './israelTime';
import type { Item } from './moodle/items';
import { t } from './page';
import { changeSaved } from './pack';

export const TITLE_MAX = 200;

export interface OwnTask {
  /** `Date.now()` when it was made; far above Moodle's event IDs. */
  id: number;
  title: string;
  /** `name` is Moodle's full one. */
  course: { id: number; name: string };
  /** 23:59 in Israel on the chosen day, ms. */
  at: number;
  /** When `at` last got a new value, ms. */
  dated: number;
  done?: number;
}

export const cleanTitle = (title: string) => clean(title).slice(0, TITLE_MAX).trim();

/** The end of a date field's day ("YYYY-MM-DD") in Israel; undefined for an impossible one. */
export function dueAt(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return israelTime(year!, month!, day!, 23, 59);
}

/** The date field's value for this moment in Israel. */
export const dateValue = (at: number) =>
  new Date(israelDay(at) * 86_400_000).toISOString().slice(0, 10);

/** "Tue, 5 Jan": no hour, and the year only when it is another one. */
export function ownDay(at: number, now: number) {
  const otherYear = dateValue(at).slice(0, 4) !== dateValue(now).slice(0, 4);
  return israelDate(at, t('locale'), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(otherYear && { year: 'numeric' }),
  });
}

export const readOwn = async (baseUrl: string): Promise<OwnTask[]> => {
  const { ownTasks } = await browser.storage.local.get('ownTasks');
  return (ownTasks as Record<string, OwnTask[]> | undefined)?.[baseUrl] ?? [];
};

export const changeOwn = (
  baseUrl: string,
  id: number,
  change: (old?: OwnTask) => OwnTask | undefined,
) => changeSaved<OwnTask>('ownTasks', baseUrl, id, change);

/** Where an own task is shown: its course's card. */
export const ownHash = (task?: OwnTask) => `#tasks${task ? `/${task.course.id}` : ''}`;

/** The open ones, in the shape of the homework list, for the number and the popup. */
export const ownItems = (tasks: OwnTask[]): Item[] =>
  tasks
    .filter((task) => !task.done)
    .map((task) => ({
      id: task.id,
      kind: 'homework',
      title: task.title,
      course: task.course,
      at: task.at,
      durationMs: 0,
      actionable: true,
      url: `${browser.runtime.getURL('/dashboard.html')}${ownHash(task)}`,
      own: true,
    }));
