/** Downloading a course's class files (docs/DOWNLOADS.md, docs/NOTEBOOK.md): the button and its panel. */
import { Icon } from '../../components/Icon';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
  download,
  fileNames,
  MAX_SOURCES,
  safeName,
  shownName,
  type Download,
  type Outcome,
  type Result,
  type Unfit,
} from '../../lib/notebook/download';
import { t } from '../../lib/page';
import type { Block, FileEntry, Files } from '../../lib/tabs';
import { Notice } from './parts';

export const NOTEBOOK_URL = 'https://notebook.google.com/';
const ACCESS = { permissions: ['downloads' as const] };
/** Reasons that may not happen again, and what did not fit with the rest. */
const AGAIN = ['download', 'folder', 'full', 'save', 'stopped'];

type Listed = FileEntry & { section?: string; saveAs: string };

interface Panel {
  key: string;
  step: 'choose' | 'downloading' | 'result';
  /** What the user ticked or cleared; the rest follows the stars. */
  ticks: ReadonlyMap<number, boolean>;
  /** Loose files for NotebookLM, not one ZIP. Not saved. */
  loose?: boolean;
  /** Chrome already allows downloads. */
  allowed?: boolean;
  refused?: boolean;
  none?: boolean;
  busy?: boolean;
  /** Set when a downloading starts. */
  mode?: Download['mode'];
  progress?: { folder: string } | { at: number; total: number; name: string } | { zipping: true };
  paused?: boolean;
  result?: Outcome & { items: Listed[]; course: string };
}

const courseName = (block: Block<Files>) => block.course?.name ?? block.name;

function listed(block: Block<Files>): Listed[] {
  const files = block.sections.flatMap((s) => s.files.map((f) => ({ ...f, section: s.name })));
  const names = new Map(
    ['resource', 'folder'].flatMap((module) => [
      ...fileNames(files.filter((f) => f.module === module)),
    ]),
  );
  return files.filter((f) => !f.hidden).map((f) => ({ ...f, saveAs: names.get(f.id) ?? f.name }));
}

function cantReason(file: Listed, baseUrl: string): string | undefined {
  if (file.url.startsWith(`${baseUrl}/course/view.php`)) return 'nbCant_locked';
  if (file.module === 'resource' || file.module === 'folder') return undefined;
  if (!file.module) return 'nbCant_unknown';
  return ['url', 'page'].includes(file.module) ? `nbCant_${file.module}` : 'nbCant_other';
}

const reason = (result: Result) => t(`nbNo_${result.kind}`);

const unfitReason = (unfit: Unfit) =>
  unfit.kind === 'big' ? (
    t('nbUnfit_big')
  ) : unfit.type ? (
    <>
      {t('nbUnfit_type')} <bdi>{unfit.type}</bdi>
    </>
  ) : (
    t('nbUnfit_unknown')
  );

const came = (rows: Outcome['rows']) => rows.filter((r) => r.result.kind === 'done').length;

/** Everything that was to come came. */
const success = ({ rows }: Outcome) => rows.length > 0 && came(rows) === rows.length;

/** `stopped`: the user pressed "עצירה", or left the pause. */
function summary({ rows, empty }: Outcome, mode: Download['mode']) {
  const done = came(rows);
  const missing = rows.length - done;
  if (!rows.length && empty.length) return t('nbOnlyEmpty');
  if (mode === 'zip') {
    if (done && !missing) {
      return done === 1 ? t('nbZipOne') : `${t('nbZipMany')} ${done} ${t('nbZipManyEnd')}`;
    }
    if (done) {
      return missing === 1
        ? t('nbZipMissOne')
        : `${t('nbZipMiss')} ${missing} ${t('nbZipMissEnd')}`;
    }
    if (rows.some((r) => r.result.kind === 'stopped')) return t('nbZipStopped');
    if (rows.some((r) => r.result.kind === 'save')) return t('nbZipNotSaved');
  }
  if (!done) return t('nbNoneDown');
  if (missing)
    return `${t('nbSomeDown')} ${done} ${t('nbOutOf')} ${rows.length} ${t('nbFilesEnd')}`;
  return done === 1 ? t('nbOneDown') : `${done} ${t('nbAllDown')}`;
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

  async function start(block: Block<Files>, items: Listed[]) {
    // First: nothing may be awaited before it, or Chrome refuses to ask.
    const asked = browser.permissions.request(ACCESS);
    if (busy.current) return;
    busy.current = true;
    update({ refused: false, busy: false, none: false });
    const course = safeName(courseName(block), t('nbCourseName'));
    const mode =
      items.length === 1 && items[0]!.module !== 'folder'
        ? 'single'
        : panel!.loose
          ? 'loose'
          : 'zip';
    let outcome: Outcome | 'busy';
    try {
      if (!(await asked.catch(() => false))) return void update({ refused: true });
      const mine: NonNullable<typeof run.current> = { stop: new AbortController() };
      run.current = mine;
      update({ step: 'downloading', mode, allowed: true, progress: undefined, result: undefined });
      setStatus(t('nbStarting'));
      focus('nb-progress');
      outcome = await download({
        baseUrl,
        items: items.map((f) => ({ url: f.url, name: f.saveAs, folder: f.module === 'folder' })),
        mode,
        course,
        fallback: t('nbFileName'),
        stop: mine.stop.signal,
        onFolder: (folder) => update({ progress: { folder }, paused: false }),
        onFile: (at, total, name) => update({ progress: { at, total, name }, paused: false }),
        onZip: () => update({ progress: { zipping: true }, paused: false }),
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
      outcome = {
        rows: items.map((f, item) => ({
          item,
          name: f.saveAs,
          url: f.url,
          result: { kind: 'download' },
        })),
        empty: [],
      };
    } finally {
      busy.current = false;
    }
    const idle = { paused: false, progress: undefined };
    if (outcome === 'busy') {
      update({ ...idle, step: 'choose', busy: true });
      setStatus(t('nbBusy'));
      return void focus('nb-title');
    }
    update({ ...idle, step: 'result', result: { ...outcome, items, course } });
    setStatus(summary(outcome, mode));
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
    const { items, rows } = panel!.result!;
    const ticks = new Map(listed(block).map((f) => [f.id, false]));
    for (const { item, result } of rows) {
      if (AGAIN.includes(result.kind)) ticks.set(items[item]!.id, true);
    }
    setStatus('');
    focus('nb-title');
    setPanel({ ...fresh(block.key, ticks), loose: panel!.loose });
    void checkAllowed();
  }

  const press = (label: ComponentChildren, onClick: () => void, className?: string) => (
    <button type="button" class={className} onClick={(e) => e.detail > 1 || onClick()}>
      {label}
    </button>
  );
  const help = (label: string) => (
    <a href="dashboard.html#help/notebook" target="_blank">
      {t(label)}
    </a>
  );
  const title = (
    <h3 class="ask-title" data-at="nb-title" tabIndex={-1}>
      {t('nbButton')}
    </h3>
  );

  function chooseBox(block: Block<Files>) {
    const { ticks, loose, none, refused, allowed, busy: elsewhere } = panel!;
    const all = listed(block);
    const sendable = all.filter((f) => !cantReason(f, baseUrl));
    const cant = all.filter((f) => cantReason(f, baseUrl));
    const ticked = (f: Listed) => ticks.get(f.id) ?? !!f.packed;
    const chosen = sendable.filter(ticked);
    const tracked = chosen.filter((f) => f.tracked).length;
    const folders = chosen.filter((f) => f.module === 'folder').length;
    const files = chosen.length - folders;
    // A single file is saved as it is.
    const choice = chosen.length > 1 || folders > 0;
    const notebook = choice && !!loose;
    const tick = (changes: [number, boolean][]) =>
      update({ ticks: new Map([...ticks, ...changes]), none: false });
    const sections = [...new Set(sendable.map((f) => f.section))];
    return (
      <>
        {title}
        {elsewhere && <Notice text="nbBusy" />}
        <fieldset>
          <legend>{t('nbWhat')}</legend>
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
                            <Icon name="star" full />
                            <span class="sr">{t('nbStarred')} </span>
                          </>
                        )}
                        <bdi>{file.name}</bdi>
                        {file.module === 'folder' && <span class="muted"> · {t('nbFolder')}</span>}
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
        {choice && (
          <fieldset class="nb-how">
            <legend>{t('nbHow')}</legend>
            {[false, true].map((value) => (
              <label key={String(value)} class="nb-tick">
                <input
                  type="radio"
                  name={`nb-how-${block.key}`}
                  checked={!!loose === value}
                  onChange={() => update({ loose: value })}
                />
                <span>{t(value ? 'nbLoose' : 'nbZip')}</span>
              </label>
            ))}
            {notebook && (
              <p class="muted">
                {t('nbKinds')} {help('nbHowAdd')}
              </p>
            )}
          </fieldset>
        )}
        {tracked > 0 && (
          <Notice>
            {tracked === 1 ? (
              t('nbTrackedOne')
            ) : (
              <>
                {t('nbTracked')} <bdi>{tracked}</bdi> {t('nbTrackedMany')}
              </>
            )}
          </Notice>
        )}
        {notebook && files > MAX_SOURCES && (
          <Notice>
            {t('nbChosen')} <bdi>{files}</bdi> {t('nbOverLimit')}
          </Notice>
        )}
        {notebook && <p class="muted">{t('nbRights')}</p>}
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
              t(folders ? 'nbGetFolder' : 'nbGetOne')
            ) : (
              <>
                {t('nbGetMany')} <bdi>{chosen.length}</bdi> {t(folders ? 'nbItems' : 'nbFiles')}
              </>
            )}
          </button>
          {press(t('cancel'), close)}
        </div>
      </>
    );
  }

  function downloadingBox() {
    const { progress, paused, mode } = panel!;
    const file = progress && 'at' in progress ? progress : undefined;
    return (
      <>
        {title}
        {paused ? (
          <div data-at="nb-paused" tabIndex={-1}>
            <Notice text="nbPaused" />
          </div>
        ) : (
          <div data-at="nb-progress" tabIndex={-1}>
            <progress value={file?.at} max={file?.total} aria-label={t('nbDownloading')} />
            <p>
              {file ? (
                <>
                  {t('nbDownloading')} <bdi>{file.at + 1}</bdi> {t('nbOutOf')}{' '}
                  <bdi>{file.total}</bdi>: <bdi>{shownName(file.name)}</bdi>
                </>
              ) : progress && 'folder' in progress ? (
                <>
                  {t('nbReading')} <bdi>{progress.folder}</bdi>…
                </>
              ) : (
                t(progress ? 'nbZipping' : 'nbStarting')
              )}
            </p>
          </div>
        )}
        <p class="muted">{t(mode === 'zip' ? 'nbStayZip' : 'handStay')}</p>
        {/* Chrome's "ask where to save" opens a window for every loose file. */}
        {mode === 'loose' && file && file.total > 1 && <p class="muted">{t('nbAskEach')}</p>}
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
    const mode = panel!.mode!;
    const outcome = panel!.result!;
    const { rows, empty, saved, course } = outcome;
    const done = rows.filter((r) => r.result.kind === 'done');
    const rest = rows.filter((r) => r.result.kind !== 'done');
    // A ZIP that was stopped or not saved says so once, not for every file.
    const unsaved = (r: (typeof rows)[number]) => ['stopped', 'save'].includes(r.result.kind);
    const noZip = mode === 'zip' && !done.length && rest.some(unsaved);
    const listedRest = noZip ? rest.filter((r) => !unsaved(r)) : rest;
    const last = done.at(-1)?.result;
    const one = done.length === 1;
    const again = rest.some((r) => AGAIN.includes(r.result.kind));
    const loose = mode === 'loose';
    // Only separate files are marked: what NotebookLM takes, and what it does not.
    const fit = done.filter((r) => r.result.kind === 'done' && !r.result.unfit);
    const unfit = done.flatMap(({ name, url, result }) =>
      result.kind === 'done' && result.unfit ? [{ name, url, why: result.unfit }] : [],
    );
    const forNotebook = loose && fit.length > 0;
    const show =
      last?.kind === 'done' &&
      press(
        t(loose ? 'nbShow' : 'nbShowFile'),
        () => void browser.downloads.show(last.id),
        'primary',
      );
    const after = (
      <>
        {again &&
          press(
            t(loose ? 'nbGoOn' : 'nbRetry'),
            () => goOn(block),
            done.length ? undefined : 'primary',
          )}
        {press(t('close'), close)}
      </>
    );
    return (
      <>
        {title}
        <div data-at="nb-summary" tabIndex={-1}>
          {rest.length || !done.length ? (
            <Notice>
              {success(outcome) && <Icon name="check" />}
              {summary(outcome, mode)}
            </Notice>
          ) : (
            <p>
              <strong>
                {success(outcome) && <Icon name="check" />}
                {summary(outcome, mode)}
              </strong>
            </p>
          )}
        </div>
        {!noZip && empty.length > 0 && (
          <p class="muted">
            {t('nbEmpty')}{' '}
            {empty.map((name, i) => (
              <span key={i}>
                {i > 0 && ', '}
                <bdi>{name}</bdi>
              </span>
            ))}
            .
          </p>
        )}
        {saved && (
          <p>
            {mode === 'zip' ? (
              <>
                {t('nbFileCalled')} <bdi>{shownName(saved)}</bdi>
              </>
            ) : (
              <bdi>{shownName(saved)}</bdi>
            )}
          </p>
        )}
        {saved && mode === 'zip' && <p class="muted">{t('nbNoZip')}</p>}
        {loose && done.length > 0 && (
          <>
            <p>
              {t(one ? 'nbWhereOne' : 'nbWhereMany')} <bdi>{course}</bdi>.
              {forNotebook && ` ${t(fit.length === 1 ? 'nbNotYetOne' : 'nbNotYetMany')}`}
            </p>
            {forNotebook && <p class="muted">{t('nbOldToo')}</p>}
            {fit.length > MAX_SOURCES && (
              <Notice>
                {t('nbSomeDown')} <bdi>{fit.length}</bdi> {t('nbOverLimit')}
              </Notice>
            )}
          </>
        )}
        {unfit.length > 0 && (
          <>
            <p>
              <strong>
                {t(unfit.length === 1 ? 'nbUnfitOne' : 'nbUnfitMany')} (<bdi>{unfit.length}</bdi>)
              </strong>
            </p>
            <ul>
              {unfit.map(({ name, url, why }) => (
                <li key={url}>
                  <bdi>{shownName(name)}</bdi>
                  <span class="muted nb-why">{unfitReason(why)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {listedRest.length > 0 && (
          <>
            <p>
              <strong>
                {t('nbRestList')} (<bdi>{listedRest.length}</bdi>)
              </strong>
            </p>
            <ul>
              {listedRest.map(({ name, url, result }) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noreferrer">
                    <bdi>{shownName(name)}</bdi>
                  </a>
                  <span class="muted nb-why">{reason(result)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {forNotebook && (
          <details>
            <summary>
              {t(unfit.length ? 'nbFitList' : 'nbDoneList')} (<bdi>{fit.length}</bdi>)
            </summary>
            <ul>
              {fit.map(({ name, url }) => (
                <li key={url}>
                  <bdi>{shownName(name)}</bdi>
                </li>
              ))}
            </ul>
          </details>
        )}
        {loose && (forNotebook || !done.length) ? (
          <>
            <div class="ask-acts">
              {show}
              <a class="button" href={NOTEBOOK_URL} target="_blank" rel="noreferrer">
                {t('nbOpen')}
              </a>
              {help('nbHowAdd')}
            </div>
            <div class="ask-acts nb-after">{after}</div>
          </>
        ) : (
          <div class="ask-acts">
            {show}
            {after}
          </div>
        )}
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
        !!block.course &&
        !block.courseGone &&
        listed(block).some((f) => f.module === 'resource' || f.module === 'folder');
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
