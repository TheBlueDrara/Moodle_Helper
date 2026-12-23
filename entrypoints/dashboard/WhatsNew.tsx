import { useEffect, useState } from 'preact/hooks';
import { t } from '../../lib/page';
import {
  isChecked,
  markSeen,
  readSeen,
  whatsNew,
  type Row,
  type Seen,
} from '../../lib/moodle/changes';
import type { Tracker } from '../../lib/moodle/tracker';
import { Grade, NotChecked } from './GradePosts';

const CAP = 5;
const KINDS = {
  deadline: ['newDeadline', 'warn'],
  grade: ['newGrade', 'ok'],
  file: ['newFile', 'neutral'],
  post: ['newPost', 'neutral'],
} as const;

function Item({ row }: { row: Row }) {
  const day = new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium' });
  const time = new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium', timeStyle: 'short' });
  const [key, tone] = KINDS[row.kind];
  const due = (at?: number) => <bdi>{at === undefined ? t('newNoDate') : time.format(at)}</bdi>;
  return (
    <li>
      <span class={`label ${tone}`}>{t(key)}</span>{' '}
      <a href={row.url} target="_blank" rel="noreferrer" dir="auto">
        {row.title ?? t('newPostLink')}
      </a>
      <div class="muted">
        <bdi title={row.course.fullName}>{row.course.name}</bdi>
        {row.kind === 'deadline' && (
          <div>
            {t('newWas')} {due(row.was)}
            {' · '}
            <strong>
              {t('newNow')} {due(row.now)}
            </strong>
          </div>
        )}
        {row.kind === 'grade' && (
          <>
            {' · '}
            <Grade grade={row.grade} max={row.max} />
          </>
        )}
        {row.kind === 'post' && row.at !== undefined && (
          <>
            {' · '}
            <bdi>{day.format(row.at)}</bdi>
          </>
        )}
      </div>
    </li>
  );
}

// Files and posts of an unchecked course come back, so "Seen" would do nothing for them.
const canBeSeen = ({ kind, course }: Row) =>
  isChecked(course) || (!course.failed && (kind === 'grade' || kind === 'deadline'));

/** What is new, for the card and the tab's badge. `names`: the tracker with the names to show. */
export function useWhatsNew(baseUrl: string, tracker: Tracker | undefined, loading: boolean) {
  // null: read, and nothing is saved.
  const [seen, setSeen] = useState<Seen | null>();

  useEffect(() => {
    void readSeen(baseUrl).then((saved) => setSeen(saved ?? null));
  }, [baseUrl, tracker]);

  // Nothing has been checked yet, and the first answer is still on its way.
  const pending = seen === undefined || (loading && !tracker?.courses.some((c) => c.changes));
  const rows = (names: Tracker) => (seen === undefined ? [] : whatsNew(names, seen ?? undefined));
  return { seen, setSeen, pending, rows };
}

interface Props {
  baseUrl: string;
  tracker?: Tracker;
  rows: Row[];
  news: ReturnType<typeof useWhatsNew>;
}

export function WhatsNew({ baseUrl, tracker, rows, news }: Props) {
  const { seen, setSeen, pending } = news;
  // What "Undo" brings back, and the data that was on screen when "Seen" was pressed.
  const [undo, setUndo] = useState<{ seen?: Seen; fetchedAt: number }>();

  const courses = tracker?.courses ?? [];
  const unchecked = courses.filter((c) => !isChecked(c));
  const all = !tracker || (unchecked.length > 0 && unchecked.length === courses.length);
  const done = !!undo && (undo.fetchedAt === tracker?.fetchedAt || !rows.length);
  const since = Math.min(...courses.map((c) => seen?.courses[c.id]?.since ?? Infinity));
  // Deadlines and grades come first, so the cap can grow to keep them all in sight.
  const important = rows.filter((r) => r.kind === 'deadline' || r.kind === 'grade').length;
  const shown = Math.max(CAP, important);
  const list = (part: Row[]) => (
    <ul>
      {part.map((row) => (
        <Item key={row.key} row={row} />
      ))}
    </ul>
  );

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

  return (
    <section class="whats-new card">
      <h2>
        {t('whatsNew')}
        {!pending && rows.length > 0 && ` (${rows.length})`}
      </h2>
      {since !== Infinity && (
        <p class="muted">
          {t('newSince')}{' '}
          <bdi>{new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium' }).format(since)}</bdi>
        </p>
      )}
      {tracker?.firstRun && <p class="muted">{t('newFirstRun')}</p>}
      {pending ? (
        <p>{t('loading')}</p>
      ) : (
        <>
          {(all || unchecked.length > 0) && (
            <NotChecked
              baseUrl={baseUrl}
              courses={unchecked}
              all={all}
              text={all ? 'newAllFailed' : 'newNotChecked'}
              saved={rows.some((r) => !isChecked(r.course))}
            />
          )}
          {rows.length > 0 && (
            <>
              {list(rows.slice(0, shown))}
              {rows.length > shown && (
                <details>
                  <summary>
                    {t('newMore')} (<bdi>{rows.length - shown}</bdi>)
                  </summary>
                  {list(rows.slice(shown))}
                </details>
              )}
            </>
          )}
          {!done && !rows.length && !all && !unchecked.length && <p>{t('newNone')}</p>}
        </>
      )}
      <div role="status">{done && <p>{t('newSeenDone')}</p>}</div>
      {!pending && (done || rows.some(canBeSeen)) && (
        <button type="button" onClick={(e) => void toggle(e)}>
          {t(done ? 'newUndo' : 'newSeen')}
        </button>
      )}
    </section>
  );
}
