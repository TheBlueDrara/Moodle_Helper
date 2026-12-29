/** The study pack of a course: stars, notes, and what moves where when one is pressed. */
import { Icon } from '../../components/Icon';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { changePack, NOTE_MAX, setHidden, type PackFile } from '../../lib/pack';
import { t } from '../../lib/page';
import type { Block, FileEntry, Files, PackRow } from '../../lib/tabs';
import { Row, Title } from './parts';

export function Star(props: {
  name: string;
  packed?: boolean;
  /** For moving focus to it. */
  at?: string;
  onPress: (star: HTMLElement) => void;
}) {
  const { name, packed, at, onPress } = props;
  return (
    <button
      type="button"
      class="star"
      data-at={at}
      aria-pressed={!!packed}
      aria-label={`${t('packStar')}: ${name}`}
      title={t(packed ? 'packRemove' : 'packAdd')}
      // The second click of a double click must not undo the first.
      onClick={(e) => e.detail > 1 || onPress(e.currentTarget)}
    >
      <Icon name="star" full={packed} />
    </button>
  );
}

interface Draft {
  text: string;
  /** The note when the editor opened. */
  was: string;
  failed?: boolean;
}

const without = <T,>(all: Record<number, T>, id: number) => {
  const rest = { ...all };
  delete rest[id];
  return rest;
};

export function usePack(baseUrl: string) {
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  /** Files whose removal is being asked about, with the star that was pressed. */
  const [asks, setAsks] = useState<Record<number, HTMLElement>>({});
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  // What to focus once it is on screen, and the star that must not move under the mouse.
  const focusNext = useRef<string | HTMLElement | undefined>(undefined);
  const held = useRef<{ star: HTMLElement; top: number } | undefined>(undefined);

  // Leaving the page would lose a changed note.
  const unsaved = Object.values(drafts).some((draft) => draft.text !== draft.was);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);

  useLayoutEffect(() => {
    const keep = held.current;
    // Until the change is on screen, the star still shows its old state.
    if (keep && keep.star.getAttribute('aria-pressed') !== keep.star.dataset.was) {
      held.current = undefined;
      const moved = () => keep.star.getBoundingClientRect().top - keep.top;
      scrollBy(0, moved());
      const short = moved();
      // A page too short to scroll that far gets the room.
      if (short > 1) {
        const room = parseFloat(panel.current!.style.paddingBottom) || 0;
        const empty = Math.max(0, innerHeight - document.body.offsetHeight);
        panel.current!.style.paddingBottom = `${room + short + empty}px`;
        scrollBy(0, short);
      }
    }
    const next = focusNext.current;
    const element =
      typeof next === 'string'
        ? panel.current?.querySelector<HTMLElement>(`[data-at="${next}"]`)
        : next;
    if (element?.isConnected) {
      focusNext.current = undefined;
      element.focus();
    }
  });

  const save = async (
    id: number,
    change: (old?: PackFile) => PackFile | undefined,
    onFail = () => setFailed(true),
  ) => {
    setFailed(false);
    try {
      await changePack(baseUrl, id, change);
      return true;
    } catch {
      held.current = undefined;
      focusNext.current = undefined;
      onFail();
      return false;
    }
  };

  function add(block: Block<Files>, file: FileEntry & { section?: string }) {
    const { id, name, section, url } = file;
    const { id: courseId, name: short, fullName } = block.course!;
    const course = { id: courseId, name: fullName ?? short };
    setStatus('');
    void save(id, (old) => old ?? { id, course, name, section, url, added: Date.now() }).then(
      // A starred file is not hidden, also after the star is removed again.
      (ok) => void (ok && setHidden(baseUrl, id, false).catch(() => setFailed(true))),
    );
  }

  /** Hides a file from the files tab, or brings it back. */
  async function hide(file: FileEntry, hidden: boolean) {
    setFailed(false);
    setStatus('');
    try {
      await setHidden(baseUrl, file.id, hidden);
    } catch {
      return setFailed(true);
    }
    setStatus(`${t(hidden ? 'fileHidden' : 'fileShown')} ${file.name}`);
  }

  function remove(block: Block<Files>, row: PackRow, from?: HTMLElement) {
    // A star in the full list stays, and keeps the focus.
    if (from?.closest('.pack')) {
      const i = block.pack.findIndex((r) => r.id === row.id);
      const other = block.pack[i + 1] ?? block.pack[i - 1];
      focusNext.current = other ? `pack-${other.id}` : `fold-${block.key}`;
    } else focusNext.current = from;
    setDrafts((all) => without(all, row.id));
    setAsks((all) => without(all, row.id));
    void save(row.id, () => undefined).then(
      (ok) => ok && setStatus(`${t('packRemoved')} ${row.name}`),
    );
  }

  function press(block: Block<Files>, row: PackRow, star: HTMLElement) {
    const draft = drafts[row.id];
    if (row.note || (draft && draft.text !== draft.was)) {
      focusNext.current = `cancel-${row.id}`;
      setAsks((all) => ({ ...all, [row.id]: star }));
    } else remove(block, row, star);
  }

  /** A star in the full list, or on a new row. */
  function toggle(block: Block<Files>, file: FileEntry & { section?: string }, star: HTMLElement) {
    // Not "in a fold": a new row can be inside a card. While filtering the pack's row is not shown.
    if (star.closest('.sect, .filtered')) {
      star.dataset.was = star.getAttribute('aria-pressed')!;
      held.current = { star, top: star.getBoundingClientRect().top };
    } else focusNext.current = `pack-${file.id}`;
    const row = block.pack.find((r) => r.id === file.id);
    if (!row) return add(block, file);
    // Asking opens above, and takes the focus there.
    if (row.note || drafts[row.id]) held.current = undefined;
    press(block, row, star);
  }

  const close = (id: number) => {
    focusNext.current = `note-${id}`;
    setDrafts((all) => without(all, id));
  };

  async function saveNote(block: Block<Files>, row: PackRow) {
    const { id, name, section, url } = row;
    const { text } = drafts[id]!;
    const { id: courseId, name: short, fullName } = block.course!;
    const course = { id: courseId, name: fullName ?? short };
    // Removed in another tab meanwhile: saving brings it back, or the text would be lost.
    const ok = await save(
      id,
      (old) => ({
        ...(old ?? { id, course, name, section, url: url ?? '', added: Date.now() }),
        note: text,
      }),
      // The alert is in the editor, which stays open with its text.
      () => setDrafts((all) => ({ ...all, [id]: { ...all[id]!, failed: true } })),
    );
    if (!ok) return;
    setStatus(t('noteSaved'));
    close(id);
  }

  function Question({ block, row }: { block: Block<Files>; row: PackRow }) {
    const { id } = row;
    const ask = asks[id];
    const cancelAsk = () => {
      focusNext.current = ask;
      setAsks((all) => without(all, id));
    };
    return (
      ask && (
        <div
          class="panelbox"
          role="group"
          aria-label={`${row.name}: ${t('packAsk')}`}
          onKeyDown={(e) => e.key === 'Escape' && cancelAsk()}
        >
          <p>{t('packAsk')}</p>
          <button type="button" class="danger" onClick={() => remove(block, row, ask)}>
            {t('packAskYes')}
          </button>{' '}
          <button type="button" data-at={`cancel-${id}`} onClick={cancelAsk}>
            {t('cancel')}
          </button>
        </div>
      )
    );
  }

  /** The question about removing this file, where its row is not the pack's. */
  function question(block: Block<Files>, file: FileEntry) {
    const row = block.pack.find((r) => r.id === file.id);
    // Called, not rendered: a new component on every render would lose the focus.
    return row && asks[row.id] && Question({ block, row });
  }

  function Under({ block, row }: { block: Block<Files>; row: PackRow }) {
    const { id } = row;
    const draft = drafts[id];
    return (
      <>
        {Question({ block, row })}
        {draft ? (
          <form
            class="panelbox"
            onSubmit={(e) => {
              e.preventDefault();
              void saveNote(block, row);
            }}
            onKeyDown={(e) => e.key === 'Escape' && draft.text === draft.was && close(id)}
          >
            <label for={`note-${id}`}>{t('noteLabel')}</label>
            <textarea
              id={`note-${id}`}
              data-at={`text-${id}`}
              rows={2}
              maxLength={NOTE_MAX}
              dir="auto"
              aria-describedby={`hint-${id}`}
              value={draft.text}
              onInput={(e) => {
                const text = e.currentTarget.value;
                setDrafts((all) => ({ ...all, [id]: { ...all[id]!, text } }));
              }}
            />
            <p class="muted" id={`hint-${id}`}>
              {t('noteHint')}
            </p>
            {draft.failed && (
              <p class="notice" role="alert">
                {t('saveFailed')}
              </p>
            )}
            <button type="submit" class="primary">
              {t('noteSave')}
            </button>{' '}
            <button type="button" onClick={() => close(id)}>
              {t('cancel')}
            </button>
          </form>
        ) : (
          row.note && (
            <p class="note" dir="auto">
              {row.note}
            </p>
          )
        )}
      </>
    );
  }

  function part(
    block: Block<Files>,
    type: (module?: string) => ComponentChildren,
    inSection: (name?: string) => ComponentChildren,
  ) {
    if (!block.pack.length) return null;
    return (
      <div class="part pack">
        <h3>{t('packTitle')}</h3>
        <ul>
          {block.pack.map((row) => (
            <Row
              key={row.key}
              title={
                <div class="starred">
                  <Star
                    name={row.name}
                    packed
                    at={`pack-${row.id}`}
                    onPress={(star) => press(block, row, star)}
                  />
                  <div>
                    <Title title={row.name} url={row.url} isNew={row.isNew} />
                    {row.gone && <span class="pill warn">{t('packGone')}</span>}
                  </div>
                </div>
              }
              middle={inSection(row.section)}
              end={
                <div class="acts">
                  <button
                    type="button"
                    data-at={`note-${row.id}`}
                    aria-label={`${t(row.note ? 'noteEdit' : 'noteAdd')}: ${row.name}`}
                    aria-expanded={!!drafts[row.id]}
                    onClick={() => {
                      focusNext.current = `text-${row.id}`;
                      const was = row.note ?? '';
                      // An open editor keeps its text.
                      setDrafts((all) => ({ [row.id]: { text: was, was }, ...all }));
                    }}
                  >
                    {t(row.note ? 'noteEdit' : 'noteAdd')}
                  </button>
                  {type(row.module)}
                </div>
              }
              under={
                // Called, not rendered: a new component on every render would lose the focus.
                (row.note || drafts[row.id] || asks[row.id]) && Under({ block, row })
              }
            />
          ))}
        </ul>
      </div>
    );
  }

  return { panel, status, failed, toggle, hide, part, question };
}
