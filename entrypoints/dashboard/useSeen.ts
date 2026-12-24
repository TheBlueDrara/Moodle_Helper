import { useEffect, useState } from 'preact/hooks';
import {
  isChecked,
  markSeen,
  readSeen,
  whatsNew,
  type Row,
  type Seen,
} from '../../lib/moodle/changes';
import type { Tracker } from '../../lib/moodle/tracker';

// Files and posts of an unchecked course come back, so "Seen" would do nothing for them.
const canBeSeen = ({ kind, course }: Row) =>
  isChecked(course) || (!course.failed && (kind === 'grade' || kind === 'deadline'));

/**
 * What is new, and the header's button that marks it seen or takes that back. `tracker` is the saved
 * one, `shown` the same with the names on screen.
 */
export function useSeen(
  baseUrl: string,
  tracker: Tracker | undefined,
  shown: Tracker | undefined,
  loading: boolean,
) {
  // null: read, and nothing is saved.
  const [seen, setSeen] = useState<Seen | null>();
  // What "Undo" brings back, and the data that was on screen when "Seen" was pressed.
  const [undo, setUndo] = useState<{ seen?: Seen; fetchedAt: number }>();

  useEffect(() => {
    void readSeen(baseUrl).then((saved) => setSeen(saved ?? null));
  }, [baseUrl, tracker]);

  // Nothing has been checked yet, and the first answer is still on its way.
  const pending = seen === undefined || (loading && !tracker?.courses.some((c) => c.changes));
  const rows = pending || !shown ? [] : whatsNew(shown, seen ?? undefined);
  const done = !!undo && (undo.fetchedAt === tracker?.fetchedAt || !rows.length);

  async function toggle(event: MouseEvent) {
    // The second click of a double click would undo at once.
    if (event.detail > 1 || !tracker) return;
    const current = await readSeen(baseUrl);
    const next = done ? undo.seen : markSeen(tracker, current);
    if (next) await browser.storage.local.set({ seen: next });
    else await browser.storage.local.remove('seen');
    // Together, or the button is gone for a moment and loses focus.
    setSeen(next ?? null);
    setUndo(done ? undefined : { seen: current, fetchedAt: tracker.fetchedAt });
  }

  return { rows, done, toggle, button: !pending && (done || rows.some(canBeSeen)) };
}
