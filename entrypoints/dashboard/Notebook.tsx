/** Downloading a course's class files for NotebookLM (docs/NOTEBOOK.md): the button and its panel. */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  download,
  fileNames,
  MAX_SOURCES,
  safeName,
  type Result,
} from '../../lib/notebook/download';
import { t } from '../../lib/page';
import type { Block, FileEntry, Files } from '../../lib/tabs';
import { Notice } from './parts';

export const NOTEBOOK_URL = 'https://notebook.google.com/';
const ACCESS = { permissions: ['downloads' as const] };
/** Reasons that may not happen again. */
const AGAIN = ['download', 'save', 'stopped'];

type Listed = FileEntry & { section?: string; saveAs: string };

interface Panel {
  key: string;
  step: 'choose' | 'downloading' | 'result';
  /** What the user ticked or cleared; the rest follows the stars. */
  ticks: ReadonlyMap<number, boolean>;
  /** Chrome already allows downloads. */
  allowed?: boolean;
  refused?: boolean;
  none?: boolean;
  busy?: boolean;
  progress?: { at: number; total: number; name: string };
  paused?: boolean;
  result?: { files: Listed[]; results: Result[]; folder: string };
}

const courseName = (block: Block<Files>) => block.course?.name ?? block.name;

function listed(block: Block<Files>): Listed[] {
  const files = block.sections.flatMap((s) => s.files.map((f) => ({ ...f, section: s.name })));
  const names = fileNames(files.filter((f) => f.module === 'resource'));
  return files.filter((f) => !f.hidden).map((f) => ({ ...f, saveAs: names.get(f.id) ?? f.name }));
}

function cantReason(file: Listed, baseUrl: string): string | undefined {
  if (file.url.startsWith(`${baseUrl}/course/view.php`)) return 'nbCant_locked';
  if (file.module === 'resource') return undefined;
  if (!file.module) return 'nbCant_unknown';
  return ['url', 'page', 'folder'].includes(file.module) ? `nbCant_${file.module}` : 'nbCant_other';
}

const sizeMb = (bytes: number) => Math.ceil(bytes / 1_048_576);

function reason(result: Result): string {
  if (result.kind === 'type') return `${t('nbNo_type')} \u2068${result.type}\u2069.`;
  if (result.kind === 'big') {
    return `${t('nbNo_big')} \u200e${sizeMb(result.size)} MB. ${t('nbNo_bigMax')}`;
  }
  return t(`nbNo_${result.kind}`);
}

const came = (results: Result[]) => results.filter((r) => r.kind === 'done').length;

function summary(results: Result[]) {
  const done = came(results);
  if (!done) return t('nbNoneDown');
  if (done < results.length) {
    return `${t('nbSomeDown')} ${done} ${t('nbOutOf')} ${results.length} ${t('nbFilesEnd')}`;
  }
  return done === 1 ? `✓ ${t('nbOneDown')}` : `✓ ${done} ${t('nbAllDown')}`;
}

export function useNotebook(baseUrl: string) {
  const [panel, setPanel] = useState<Panel>();
  const [status, setStatus] = useState('');
  const run = useRef<{ stop: AbortController; resume?: (go: boolean) => void }>(undefined);
  const busy = useRef(false);
  const focusNext = useRef<string>(undefined);

  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const element = document.querySelector<HTMLElement>(`#panel-files ${focusNext.current}`);
    if (!element) return;
    focusNext.current = undefined;
    const card = element.closest<HTMLDetailsElement>('.course-card > details');
    if (card) card.open = true;
    element.focus();
  });
  const focus = (at: string) => (focusNext.current = `[data-at="${at}"]`);

  const running = panel?.step === 'downloading';
  useEffect(() => {
    if (!running) return;
    const warn = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [running]);

  const update = (change: Partial<Panel>) => setPanel((old) => old && { ...old, ...change });
  const fresh = (key: string, ticks: Panel['ticks'] = new Map()): Panel => ({
    key,
    step: 'choose',
    ticks,
  });

  async function checkAllowed() {
    const allowed = await browser.permissions.contains(ACCESS);
    update({ allowed });
  }

  function open(block: Block<Files>) {
    if (running) return void focus('nb-progress');
    if (panel?.key === block.key) return close();
    setStatus('');
    focus('nb-title');
    setPanel(fresh(block.key));
    void checkAllowed();
  }

  function close() {
    const key = panel!.key;
    setPanel(undefined);
    setStatus('');
    focus(`nb-${key}`);
  }

  async function start(block: Block<Files>, files: Listed[]) {
    // First: nothing may be awaited before it, or Chrome refuses to ask.
    const asked = browser.permissions.request(ACCESS);
    if (busy.current) return;
    busy.current = true;
    update({ refused: false, busy: false, none: false });
    const folder = safeName(courseName(block), t('nbCourseName'));
    let results: Result[] | 'busy';
    try {
      if (!(await asked.catch(() => false))) return void update({ refused: true });
      const mine: NonNullable<typeof run.current> = { stop: new AbortController() };
      run.current = mine;
      update({ step: 'downloading', allowed: true, progress: undefined, result: undefined });
      setStatus(t('nbStarting'));
      focus('nb-progress');
      results = await download({
        baseUrl,
        files: files.map((f) => ({ url: f.url, name: f.saveAs })),
        folder: `Moodle Helper/${folder}`,
        fallback: t('nbFileName'),
        stop: mine.stop.signal,
        onFile: (at) =>
          update({ progress: { at, total: files.length, name: files[at]!.name }, paused: false }),
        onPause: () =>
          new Promise<boolean>((resolve) => {
            mine.resume = (go) => {
              mine.resume = undefined;
              update({ paused: false });
              resolve(go);
            };
            update({ paused: true });
            setStatus(t('nbPaused'));
            focus('nb-paused');
          }),
      });
    } catch (error) {
      console.warn('Download failed', error instanceof Error ? error.name : '');
      results = files.map(() => ({ kind: 'download' }));
    } finally {
      busy.current = false;
    }
    const idle = { paused: false, progress: undefined };
    if (results === 'busy') {
      update({ ...idle, step: 'choose', busy: true });
      setStatus(t('nbBusy'));
      return void focus('nb-title');
    }
    update({ ...idle, step: 'result', result: { files, results, folder } });
    setStatus(summary(results));
    focus('nb-summary');
  }

  function stop() {
    run.current!.stop.abort();
    run.current!.resume?.(false);
  }

  function resume() {
    focus('nb-progress');
    run.current!.resume?.(true);
  }

  /** Back to choosing, with only what can still work ticked. */
  function goOn(block: Block<Files>) {
    const { files, results } = panel!.result!;
    const ticks = new Map(listed(block).map((f) => [f.id, false]));
    files.forEach((file, i) => AGAIN.includes(results[i]!.kind) && ticks.set(file.id, true));
    setStatus('');
    focus('nb-title');
    setPanel(fresh(block.key, ticks));
    void checkAllowed();
  }

  const press = (label: ComponentChildren, onClick: () => void, className?: string) => (
    <button type="button" class={className} onClick={(e) => e.detail > 1 || onClick()}>
      {label}
    </button>
  );
  const help = (label: string) => (
    <a href="help.html" target="_blank">
      {t(label)}
    </a>
  );
  const title = (
    <h3 class="ask-title" data-at="nb-title" tabIndex={-1}>
      {t('nbButton')}
    </h3>
  );

  function chooseBox(block: Block<Files>) {
    const { ticks, none, refused, allowed, busy: elsewhere } = panel!;
    const all = listed(block);
    const sendable = all.filter((f) => !cantReason(f, baseUrl));
    const cant = all.filter((f) => cantReason(f, baseUrl));
    const ticked = (f: Listed) => ticks.get(f.id) ?? !!f.packed;
    const chosen = sendable.filter(ticked);
    const tracked = chosen.filter((f) => f.tracked).length;
    const tick = (changes: [number, boolean][]) =>
      update({ ticks: new Map([...ticks, ...changes]), none: false });
    const sections = [...new Set(sendable.map((f) => f.section))];
    return (
      <>
        {title}
        <p>
          {t('nbIntro')} {help('nbHowLink')}
        </p>
        {elsewhere && <Notice text="nbBusy" />}
        <fieldset>
          <legend>{t('nbFiles')}</legend>
          {sendable.length > 0 && (
            <label class="nb-tick">
              <input
                type="checkbox"
                checked={sendable.every(ticked)}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  tick(sendable.map((f) => [f.id, on]));
                }}
              />
              <span>
                {t('nbAll')} (<bdi>{sendable.length}</bdi>)
              </span>
            </label>
          )}
          <div class="nb-files">
            {sections.map((section) => (
              <div key={section ?? ''}>
                <h4>
                  <bdi>{section ?? t('filesOther')}</bdi>
                </h4>
                {sendable
                  .filter((f) => f.section === section)
                  .map((file) => (
                    <label key={file.id} class="nb-tick">
                      <input
                        type="checkbox"
                        data-at="nb-file"
                        checked={ticked(file)}
                        onChange={(e) => tick([[file.id, e.currentTarget.checked]])}
                      />
                      <span>
                        {file.packed && (
                          <>
                            <span aria-hidden="true">★ </span>
                            <span class="sr">{t('nbStarred')} </span>
                          </>
                        )}
                        <bdi>{file.name}</bdi>
                      </span>
                    </label>
                  ))}
              </div>
            ))}
          </div>
        </fieldset>
        {cant.length > 0 && (
          <details>
            <summary>
              {t('nbCant')} (<bdi>{cant.length}</bdi>)
            </summary>
            <ul>
              {cant.map((file) => (
                <li key={file.id}>
                  <bdi>{file.name}</bdi>
                  <span class="muted nb-why">{t(cantReason(file, baseUrl)!)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p class="muted">{t('nbKinds')}</p>
        {tracked > 0 && (
          <Notice>
            {t('nbTracked')}{' '}
            {tracked === 1 ? (
              t('nbTrackedOne')
            ) : (
              <>
                <bdi>{tracked}</bdi> {t('nbTrackedMany')}
              </>
            )}
          </Notice>
        )}
        {chosen.length > MAX_SOURCES && (
          <Notice>
            {t('nbChosen')} <bdi>{chosen.length}</bdi> {t('nbOverLimit')}
          </Notice>
        )}
        <p class="muted">{t('nbRights')}</p>
        {none && (
          <p class="field-error" role="alert">
            {t('nbNone')}
          </p>
        )}
        {refused && (
          <p class="field-error" role="alert">
            {t('nbRefused')}
          </p>
        )}
        {allowed === false && <p class="muted">{t('nbWillAsk')}</p>}
        <div class="ask-acts">
          <button
            type="button"
            class="primary"
            onClick={(e) => {
              if (e.detail > 1) return;
              if (chosen.length) return void start(block, chosen);
              update({ none: true });
              focus('nb-file');
            }}
          >
            {!chosen.length ? (
              t('nbGet')
            ) : chosen.length === 1 ? (
              t('nbGetOne')
            ) : (
              <>
                {t('nbGetMany')} <bdi>{chosen.length}</bdi> {t('nbFiles')}
              </>
            )}
          </button>
          {press(t('cancel'), close)}
        </div>
      </>
    );
  }

  function downloadingBox() {
    const { progress, paused } = panel!;
    return (
      <>
        {title}
        {paused ? (
          <div data-at="nb-paused" tabIndex={-1}>
            <Notice text="nbPaused" />
          </div>
        ) : (
          <div data-at="nb-progress" tabIndex={-1}>
            <progress value={progress?.at} max={progress?.total} aria-label={t('nbDownloading')} />
            <p>
              {progress ? (
                <>
                  {t('nbDownloading')} <bdi>{progress.at + 1}</bdi> {t('nbOutOf')}{' '}
                  <bdi>{progress.total}</bdi>: <bdi>{progress.name}</bdi>
                </>
              ) : (
                t('nbStarting')
              )}
            </p>
          </div>
        )}
        <p class="muted">{t('handStay')}</p>
        <div class="ask-acts">
          {paused && (
            <>
              <a class="button primary" href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
                {t('openMoodle')}
              </a>
              {press(t('handContinue'), resume)}
            </>
          )}
          {press(t('nbStop'), stop)}
        </div>
      </>
    );
  }

  function resultBox(block: Block<Files>) {
    const { files, results, folder } = panel!.result!;
    const rows = files.map((file, i) => ({ file, result: results[i]! }));
    const done = rows.filter((r) => r.result.kind === 'done');
    const rest = rows.filter((r) => r.result.kind !== 'done');
    const last = done.at(-1)?.result;
    const one = done.length === 1;
    const again = rest.some((r) => AGAIN.includes(r.result.kind));
    return (
      <>
        {title}
        <div data-at="nb-summary" tabIndex={-1}>
          {rest.length ? (
            <Notice>{summary(results)}</Notice>
          ) : (
            <p>
              <strong>{summary(results)}</strong>
            </p>
          )}
        </div>
        {done.length > 0 && (
          <>
            <p>
              {t(one ? 'nbWhereOne' : 'nbWhereMany')} <bdi>{folder}</bdi>.{' '}
              {t(one ? 'nbNotYetOne' : 'nbNotYetMany')}
            </p>
            <p class="muted">{t('nbOldToo')}</p>
          </>
        )}
        {rest.length > 0 && (
          <>
            <p>
              <strong>
                {t('nbRestList')} (<bdi>{rest.length}</bdi>)
              </strong>
            </p>
            <ul>
              {rest.map(({ file, result }) => (
                <li key={file.id}>
                  <a href={file.url} target="_blank" rel="noreferrer">
                    <bdi>{file.name}</bdi>
                  </a>
                  <span class="muted nb-why">{reason(result)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {done.length > 0 && (
          <details>
            <summary>
              {t('nbDoneList')} (<bdi>{done.length}</bdi>)
            </summary>
            <ul>
              {done.map(({ file }) => (
                <li key={file.id}>
                  <bdi>{file.name}</bdi>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div class="ask-acts">
          {last?.kind === 'done' &&
            press(t('nbShow'), () => void browser.downloads.show(last.id), 'primary')}
          <a class="button" href={NOTEBOOK_URL} target="_blank" rel="noreferrer">
            {t('nbOpen')}
          </a>
          {help('nbHowAdd')}
        </div>
        <div class="ask-acts nb-after">
          {again && press(t('nbGoOn'), () => goOn(block), done.length ? undefined : 'primary')}
          {press(t('close'), close)}
        </div>
      </>
    );
  }

  return {
    status: (
      <p role="status" class="sr">
        {status}
      </p>
    ),
    /** The first thing inside an open card. */
    card(block: Block<Files>) {
      const mine = panel?.key === block.key ? panel : undefined;
      // An open panel stays, whatever a refresh says about the files.
      const offered =
        !!block.course && !block.courseGone && listed(block).some((f) => f.module === 'resource');
      if (!mine && !offered) return null;
      // Called, not rendered: a new component on every render would lose the focus.
      return (
        <>
          <p class="line">
            <button
              type="button"
              data-at={`nb-${block.key}`}
              aria-label={`${t('nbButton')}: ${courseName(block)}`}
              aria-expanded={!!mine}
              onClick={(e) => e.detail > 1 || open(block)}
            >
              {t('nbButton')}
            </button>
          </p>
          {mine && (
            <div
              class="panelbox hand-in nb"
              onKeyDown={(e) => {
                if (e.key !== 'Escape' || mine.step === 'downloading') return;
                if (mine.step === 'result' || !mine.ticks.size) close();
              }}
            >
              {mine.step === 'choose'
                ? chooseBox(block)
                : mine.step === 'downloading'
                  ? downloadingBox()
                  : resultBox(block)}
            </div>
          )}
        </>
      );
    },
  };
}
