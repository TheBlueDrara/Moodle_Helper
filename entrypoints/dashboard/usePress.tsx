/** A button that works through a מידע-נט tab, and the line that says how it goes. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../lib/page';
import type { FileState } from './getFile';
import { YedionLink } from './parts';

/** The message of each state. */
export type Lines = Partial<Record<FileState, string>>;

type Run = (report: (state: FileState) => void, signal: AbortSignal) => Promise<void>;

/** `hint`: how to do it by hand, after a failure. */
export function PressLine({
  state,
  lines,
  hint,
}: {
  state: FileState;
  lines: Lines;
  hint?: string;
}) {
  return (
    <p class={state === 'working' || state === 'done' ? 'muted' : 'notice'}>
      {t(lines[state]!)}
      {(state === 'failed' || state === 'missing') && (
        <>
          {' '}
          {hint && `${t(hint)} `}
          <YedionLink />
        </>
      )}
    </p>
  );
}

/** One press at a time among those that share this. Leaving the page stops it. */
export function usePress() {
  // The last press. Without a state it is still asking the open tabs.
  const [file, setFile] = useState<{ key: string; state?: FileState }>();
  const busy = !!file && (!file.state || file.state === 'working' || file.state === 'login');
  // Ahead of the screen, so that a second press right away does nothing.
  const pressing = useRef(false);
  const last = useRef<AbortController>(undefined);
  useEffect(() => () => last.current?.abort(), []);
  useEffect(() => {
    if (file?.state !== 'done') return;
    // It stays while it has the focus.
    const timer = setInterval(() => {
      if (!document.activeElement?.matches('[data-line]')) setFile(undefined);
    }, 10_000);
    return () => clearInterval(timer);
  }, [file]);
  // A button that is gone once its press ended passes its focus to the line. Read during the render,
  // while the button is still on screen.
  const pressed = useRef<HTMLElement>(undefined);
  const lost = useRef(false);
  const focused = !!pressed.current && document.activeElement === pressed.current;
  useLayoutEffect(() => {
    if (focused && !pressed.current!.isConnected) lost.current = true;
    if (!lost.current || (file?.state !== 'done' && file?.state !== 'failed')) return;
    lost.current = false;
    if (document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(`[data-line="${file.key}"]`)?.focus();
  });

  async function press(key: string, run: Run) {
    if (pressing.current) return;
    pressing.current = true;
    // It may still be watching the page after "done".
    last.current?.abort();
    last.current = new AbortController();
    pressed.current = undefined;
    lost.current = false;
    setFile({ key });
    const report = (state: FileState) => {
      pressing.current = state === 'working' || state === 'login';
      setFile({ key, state });
    };
    await run(report, last.current.signal);
  }

  /** `at`: the `line` that answers this button. */
  const button = (at: string, run: Run, label: string, style?: 'primary' | 'quiet') => (
    <button
      type="button"
      class={style}
      aria-disabled={busy}
      onClick={(e) => {
        if (e.detail > 1 || pressing.current) return;
        const element = e.currentTarget;
        void press(at, run);
        pressed.current = element;
      }}
    >
      {t(label)}
    </button>
  );

  const line = (at: string, lines: Lines, hint?: string) => (
    <div role="status" class="exam-line" data-line={at} tabIndex={-1}>
      {file?.key === at && file.state && <PressLine state={file.state} lines={lines} hint={hint} />}
    </div>
  );

  return { file, busy, press, button, line };
}
