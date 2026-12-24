/** One colour slot (1 to 9) per course, kept while the course is listed. */
import { PREFIX } from './courseName';

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
// Self-study units (לומדה) leave the first colours to the real courses.
const SELF_STUDY = [8, 9, 1, 2, 3, 4, 5, 6, 7];

export function assignSlots(
  saved: Record<number, number>,
  courses: { id: number; name: string }[],
): Record<number, number> {
  const slots: Record<number, number> = {};
  for (const { id } of courses) if (saved[id]) slots[id] = saved[id];
  for (const { id, name } of courses) {
    if (slots[id]) continue;
    const used = Object.values(slots);
    const uses = (slot: number) => used.filter((s) => s === slot).length;
    const order = name.replace(PREFIX, '').startsWith('לומדה') ? SELF_STUDY : SLOTS;
    slots[id] =
      order.find((s) => !used.includes(s)) ??
      SLOTS.reduce((best, s) => (uses(s) < uses(best) ? s : best));
  }
  return slots;
}

export async function readCourseColors(baseUrl: string): Promise<Record<number, number>> {
  const { courseColors } = await browser.storage.local.get('courseColors');
  const stored = courseColors as { baseUrl: string; slots: Record<number, number> } | undefined;
  return stored?.baseUrl === baseUrl ? stored.slots : {};
}

/** No saved slot, no class: the course stays neutral. */
export const colorClass = (colors: Record<number, number>, id: number) =>
  colors[id] ? `c${colors[id]}` : '';
