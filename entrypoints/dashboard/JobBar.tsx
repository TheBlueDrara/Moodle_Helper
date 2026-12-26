/**
 * The one long job (the smaller copy, the sound, or all the recordings of a course) and its bar at
 * the bottom of the window (docs/VIDEO.md). The state lives in `App`, so it goes on over every tab.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { came, canRetry, summary, type End, type Quality } from '../../lib/moodle/videoQueue';
import {
  LIMIT,
  megabytes,
  minutesLeft,
  PORT,
  type Kind,
  type Note,
  type Start,
} from '../../lib/moodle/videoRate';
import { loggedIn } from '../../lib/notebook/download';
import { t } from '../../lib/page';
import { ARRIVE, follow, nextDownload } from './followDownload';
import { closeVideo, getVideo, openVideo } from './getVideo';

/** Without any word from the script for this long, it is stuck. */
const SILENT = 60_000;
/** Time for the download to take the file before its tab is closed. */
const TAKE = 10_000;
const EXPOSED = 'content-range, content-length, accept-ranges';

export interface Request {
  kind: Kind;
  /** Course and lesson. */
  title: string;
  pageUrl: string;
  name: string;
  /** For a file that is already small, and saved as it is. */
  fullName: string;
}

/** All the recordings that were chosen in one course. */
export interface Queue {
  kind: Quality;
  course: string;
  baseUrl: string;
  items: { label: string; pageUrl: string; name: string; fullName: string }[];
}

interface Batch {
  queue: Queue;
  seq: number;
  phase: 'running' | 'paused' | 'done';
  /** The recording that runs now, and how far it is. */
  at: number;
  part?: { doing: Quality; done: number };
  ends: End[];
  stopped?: boolean;
}

/** A queued download: how to stop it, and where its progress goes. */
interface Follow {
  stop: AbortSignal;
  progress: (doing: Quality, done: number) => void;
}

/** Chrome neither freezes nor drops this page, also when it is hidden. Returns how to end that. */
function stayAwake() {
  let release!: () => void;
  const over = new Promise<void>((resolve) => (release = resolve));
  // A page that holds a lock is not frozen.
  void navigator.locks.request('recordings-queue', { mode: 'shared' }, () => over);
  const keep = async (autoDiscardable: boolean) => {
    const tab = await browser.tabs.getCurrent();
    if (tab?.id !== undefined) await browser.tabs.update(tab.id, { autoDiscardable });
  };
  void keep(false).catch(() => {});
  return () => {
    release();
    void keep(true).catch(() => {});
  };
}

/** The file as it is, followed until Chrome has it. */
async function full(pageUrl: string, name: string, to: Follow): Promise<End> {
  let address: string | undefined;
  const next = nextDownload((item) => item.url === address);
  try {
    const end = await getVideo(
      pageUrl,
      name,
      () => to.stop.aborted,
      (url) => (address = url),
    );
    // Whatever the tab showed, a download that was made is followed.
    const id = address ? await next.within(end === 'started' ? ARRIVE : 1000) : undefined;
    if (id === undefined) return end === 'started' ? 'save' : end;
    const whole = await follow(id, to.stop, (done) => to.progress('full', done));
    return whole ? 'done' : 'save';
  } finally {
    next.close();
  }
}

type Ended =
  | { state: 'done' | 'small' | 'over'; bytes: number }
  | {
      state:
        | 'tooLong'
        | 'cancelled'
        | 'failed'
        | 'closed'
        | 'page'
        | 'noVideo'
        | 'noSound'
        | 'unsupported'
        /** Only in a queue, which waits for Chrome. */
        | 'save';
    };
type State = Ended | { state: 'reading' } | { state: 'working'; done: number; left?: number };
type Job = State & { request: Request; seq: number };

const running = (job?: State) => job?.state === 'reading' || job?.state === 'working';

export function useLongJob() {
  const [job, setJob] = useState<Job>();
  const [batch, setBatch] = useState<Batch>();
  /** Goes on after the pause, or not. */
  const resume = useRef<(go: boolean) => void>(undefined);
  /** Stops the job that runs now. */
  const stop = useRef<(() => void) | undefined>(undefined);
  const trigger = useRef<HTMLElement | undefined>(undefined);
  const seq = useRef(0);

  const batching = !!batch && batch.phase !== 'done';
  const active = running(job) || batching;
  useEffect(() => {
    if (!active) return;
    const ask = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [active]);

  async function work(
    request: Request,
    show: (state: State) => void,
    cancelled: Promise<Ended>,
    queued?: Follow,
  ) {
    const { kind, pageUrl, name, fullName } = request;
    const tab: { id?: number } = {};
    let port: ReturnType<typeof browser.tabs.connect> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let later = false;
    const clean = () => closeVideo(tab.id);
    addEventListener('pagehide', clean);

    async function run(): Promise<Ended> {
      const video = await openVideo(pageUrl, tab);
      if (typeof video === 'string') return { state: video };
      const id = tab.id!;
      if (over) return { state: 'cancelled' };
      await browser.tabs.update(id, { autoDiscardable: false });
      const origin = new URL(pageUrl).origin;
      // Lets Moodle's own page read the parts it asks for. Only the answer's headers change.
      await browser.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [id],
        addRules: [
          {
            id,
            condition: {
              urlFilter: `|${video.url}|`,
              tabIds: [id],
              resourceTypes: ['xmlhttprequest'],
            },
            action: {
              type: 'modifyHeaders',
              responseHeaders: [
                { header: 'access-control-allow-origin', operation: 'set', value: origin },
                { header: 'access-control-expose-headers', operation: 'set', value: EXPOSED },
              ],
            },
          },
        ],
      });
      await browser.scripting.executeScript({ target: { tabId: id }, files: ['/video-job.js'] });
      if (over) return { state: 'cancelled' };
      port = browser.tabs.connect(id, { name: PORT });
      // The script saves a `blob:` of Moodle's origin: listened for before it starts.
      const blob = queued && nextDownload((item) => item.url.startsWith(`blob:${origin}/`));
      try {
        return await made(id, video.url, blob);
      } finally {
        blob?.close();
      }
    }

    async function made(
      id: number,
      url: string,
      blob?: ReturnType<typeof nextDownload>,
    ): Promise<Ended> {
      const note = await new Promise<Note | 'gone' | 'stuck'>((resolve) => {
        const watch = () => {
          clearTimeout(timer);
          timer = setTimeout(() => resolve('stuck'), SILENT);
        };
        /** The first progress of the whole, to tell the speed from. */
        let first: { at: number; done: number } | undefined;
        let left: number | undefined;
        let told = 0;
        port!.onMessage.addListener((got: Note) => {
          if (got.type !== 'progress') return resolve(got);
          watch();
          const { done } = got;
          const now = Date.now();
          // Less than before: it is made once more, because it came out too big.
          if (first && done < first.done) first = left = undefined;
          if (done > 0) first ??= { at: now, done };
          if (
            first &&
            now - first.at >= 10_000 &&
            done - first.done >= 0.02 &&
            now - told >= 10_000
          ) {
            told = now;
            left = (((now - first.at) / 1000) * (1 - done)) / (done - first.done);
          }
          show({ state: 'working', done, left });
        });
        port!.onDisconnect.addListener(() => resolve('gone'));
        const start: Start = { kind, url, name, limit: LIMIT };
        watch();
        port!.postMessage(start);
      });
      if (note === 'stuck') return { state: 'failed' };
      if (note === 'gone') {
        // A closed tab takes a moment to be gone.
        await new Promise((resolve) => setTimeout(resolve, 300));
        return browser.tabs.get(id).then(
          () => ({ state: 'failed' }) as const,
          () => ({ state: 'closed' }) as const,
        );
      }
      if (note.type === 'small') {
        if (queued) {
          const end = await full(pageUrl, fullName, queued);
          return end === 'done' ? { state: 'small', bytes: note.bytes } : { state: end as 'save' };
        }
        const end = await getVideo(pageUrl, fullName, () => over);
        if (end !== 'started') return { state: end };
        return { state: 'small', bytes: note.bytes };
      }
      if (note.type === 'done') {
        if (blob) {
          // The tab is closed only once Chrome has the whole file.
          const file = await blob.within(ARRIVE);
          const whole =
            file !== undefined &&
            (await follow(file, queued!.stop, (d) => queued!.progress(kind, d)));
          if (!whole) return { state: 'save' };
        } else later = true;
        const big = kind === 'small' && note.bytes > LIMIT;
        return { state: big ? 'over' : 'done', bytes: note.bytes };
      }
      return { state: note.type === 'progress' ? 'failed' : note.type };
    }

    const gone = async (): Promise<Ended> =>
      tab.id === undefined
        ? { state: 'failed' }
        : browser.tabs.get(tab.id).then(
            () => ({ state: 'failed' }) as const,
            () => ({ state: 'closed' }) as const,
          );
    const end = await Promise.race([run().catch(gone), cancelled]);
    over = true;
    clearTimeout(timer);
    // The script stops reading.
    port?.disconnect();
    if (later) setTimeout(() => void clean().then(done), TAKE);
    else {
      await clean();
      done();
    }
    function done() {
      removeEventListener('pagehide', clean);
    }
    return end;
  }

  /** One recording of a queue. */
  async function one(
    queue: Queue,
    item: Queue['items'][number],
    to: Follow,
    stopped: Promise<Ended>,
  ): Promise<End | 'cancelled'> {
    const { kind } = queue;
    if (kind === 'full') {
      // A stop does not wait for a page that is still loading.
      return Promise.race([
        full(item.pageUrl, item.name, to),
        stopped.then(() => 'cancelled' as const),
      ]);
    }
    const show = (state: State) => {
      if (state.state === 'working') to.progress(kind, state.done);
    };
    const { state } = await work({ kind, title: item.label, ...item }, show, stopped, to);
    if (state === 'small') return 'done';
    if (state === 'closed') return 'failed';
    return state;
  }

  async function startQueue(queue: Queue, from?: HTMLElement) {
    if (stop.current) return;
    trigger.current = from ?? trigger.current;
    const n = ++seq.current;
    const abort = new AbortController();
    stop.current = () => {
      abort.abort();
      resume.current?.(false);
    };
    const stopped = new Promise<Ended>((resolve) =>
      abort.signal.addEventListener('abort', () => resolve({ state: 'cancelled' })),
    );
    const ends: End[] = [];
    const show = (change: Partial<Batch>) => {
      if (seq.current === n) setBatch((old) => ({ ...old!, ...change }));
    };
    setJob(undefined);
    const awake = stayAwake();
    setBatch({ queue, seq: n, phase: 'running', at: 0, ends });
    while (ends.length < queue.items.length && !abort.signal.aborted) {
      const at = ends.length;
      show({ phase: 'running', at, part: undefined });
      const to: Follow = {
        stop: abort.signal,
        progress: (doing, done) => {
          // Nothing of a recording that is over.
          if (ends.length === at && !abort.signal.aborted) show({ part: { doing, done } });
        },
      };
      const end = await one(queue, queue.items[at]!, to, stopped).catch(() => 'failed' as const);
      // What came whole just before the stop still counts.
      if (end === 'cancelled' || (abort.signal.aborted && !came(end))) break;
      if (end === 'page' && !(await loggedIn(queue.baseUrl))) {
        if (abort.signal.aborted) break;
        const go = await new Promise<boolean>((resolve) => {
          resume.current = resolve;
          show({ phase: 'paused' });
        });
        resume.current = undefined;
        if (!go) break;
        continue;
      }
      ends.push(end);
    }
    awake();
    if (seq.current !== n) return;
    stop.current = undefined;
    show({ phase: 'done', ends: [...ends], stopped: abort.signal.aborted });
  }

  async function start(request: Request, from?: HTMLElement) {
    if (stop.current) return;
    trigger.current = from ?? trigger.current;
    const n = ++seq.current;
    setBatch(undefined);
    const show = (state: State) => {
      // Nothing of an old job, and no progress after its end.
      if (seq.current === n && (stop.current || !running(state))) {
        setJob({ ...state, request, seq: n });
      }
    };
    const cancelled = new Promise<Ended>((resolve) => {
      stop.current = () => {
        stop.current = undefined;
        resolve({ state: 'cancelled' });
      };
    });
    show({ state: 'reading' });
    const end = await work(request, show, cancelled);
    if (seq.current !== n) return;
    stop.current = undefined;
    show(end);
  }

  return {
    job,
    batch,
    batching,
    running: active,
    start,
    startQueue,
    resume: () => resume.current?.(true),
    focus: () => document.querySelector<HTMLElement>('.job-bar > div[tabindex]')?.focus(),
    cancel: () => stop.current?.(),
    close() {
      setJob(undefined);
      setBatch(undefined);
      const button = trigger.current;
      if (button?.isConnected && button.checkVisibility?.()) button.focus();
      else document.querySelector<HTMLElement>('nav a[aria-current="page"]')?.focus();
    },
  };
}

const Amount = ({ bytes }: { bytes: number }) => <bdi dir="ltr">{megabytes(bytes)} MB</bdi>;

function timeLeft(seconds?: number) {
  if (seconds === undefined) return t('jobUnknown');
  const minutes = minutesLeft(seconds);
  if (minutes < 2) return t(minutes ? 'jobOneMinute' : 'jobUnderMinute');
  return `${t('jobLeft')} ${minutes} ${t('jobMinutes')}`;
}

function said(job: Job) {
  const sound = job.request.kind === 'sound';
  const doing = t(sound ? 'jobSound' : 'jobSmall');
  switch (job.state) {
    case 'reading':
      return t('jobReading');
    case 'working':
      return (
        <>
          {doing}: <bdi dir="ltr">{Math.round(job.done * 100)}%</bdi>.{' '}
          {!sound && timeLeft(job.left)}
        </>
      );
    case 'done':
      return (
        <>
          {t(sound ? 'jobDoneSound' : 'jobDoneSmall')} <Amount bytes={job.bytes} />.{' '}
          {t('jobShould')}
        </>
      );
    case 'small':
      return (
        <>
          {t('jobAlready')} <Amount bytes={job.bytes} />. {t('jobAsIs')}
        </>
      );
    case 'over':
      return (
        <>
          {t('jobOver')} <Amount bytes={job.bytes} />. {t('jobShould')}
        </>
      );
    case 'failed':
      return t(sound ? 'jobFailedSound' : 'jobFailedSmall');
    case 'page':
      return t('recNoPage');
    case 'noVideo':
      return t('recNoVideo');
    default:
      return t(
        {
          tooLong: 'jobTooLong',
          cancelled: 'jobCancelled',
          closed: 'jobClosed',
          noSound: 'jobNoSound',
          unsupported: 'jobUnsupported',
          save: 'recAllWhySave',
        }[job.state],
      );
  }
}

const AMBER = ['over', 'tooLong', 'failed', 'closed', 'page', 'noVideo', 'noSound', 'unsupported'];
const AGAIN = ['failed', 'closed', 'page'];

const WHY = {
  page: 'recAllWhyPage',
  noVideo: 'recAllWhyVideo',
  noSound: 'recAllWhySound',
  tooLong: 'recAllWhyLong',
  save: 'recAllWhySave',
  failed: 'recAllWhyFailed',
  unsupported: 'recAllWhyFailed',
};

const DOING = { full: 'recAllDownloading', small: 'jobSmall', sound: 'jobSound' };

/** All the recordings of a course: which one runs, or what came of them. */
function QueueBar({ long, batch }: { long: ReturnType<typeof useLongJob>; batch: Batch }) {
  const { queue, phase, at, part, ends, stopped } = batch;
  const { items, kind } = queue;
  const text = useRef<HTMLDivElement>(null);
  // The start, a pause and the end take the focus, never the next recording.
  useEffect(() => text.current?.focus(), [batch.seq, phase]);
  const active = phase !== 'done';
  const waiting = items.length - at;
  const paused = `${t('recAllPaused')} ${waiting === 1 ? t('recAllWaitOne') : `${waiting} ${t('recAllWaitMany')}`}`;
  const result = active ? '' : summary(ends, items.length, !!stopped);
  const missed = items.flatMap((item, i) => {
    const end = ends[i];
    return end && !came(end) ? [{ ...item, end }] : [];
  });
  const again = missed.filter((m) => canRetry(m.end));
  const amber = phase === 'paused' || (!active && ends.some((e) => e !== 'done'));
  const short = !active && ends.filter(came).length < items.length;
  return (
    <div class={amber || short ? 'job-bar queue amber' : 'job-bar queue'}>
      <span class="sr" role="status">
        {phase === 'running' ? t('recAllButton') : phase === 'paused' ? paused : result}
      </span>
      <div ref={text} tabIndex={-1}>
        <p>
          <strong>
            <bdi>{queue.course}</bdi>
          </strong>
        </p>
        {phase === 'running' && (
          <>
            <p>
              {t('recAllItem')} <bdi>{at + 1}</bdi> {t('recOf')} <bdi>{items.length}</bdi> ·{' '}
              <bdi>{items[at]!.label}</bdi>
            </p>
            <p>
              {part ? (
                <>
                  {t(DOING[part.doing])}: <bdi dir="ltr">{Math.round(part.done * 100)}%</bdi>.
                </>
              ) : (
                t('jobReading')
              )}
            </p>
          </>
        )}
        {phase === 'paused' && <p>{paused}</p>}
        {!active && <p>{result}</p>}
      </div>
      {active ? (
        <>
          <progress
            max={items.length}
            value={at + (part?.done ?? 0)}
            aria-label={t('recAllButton')}
          />
          <p class="muted">{t(kind === 'full' ? 'recAllKeep' : 'recAllKeepTab')}</p>
          {phase === 'running' && kind === 'full' && items.length > 1 && (
            <p class="muted">{t('nbAskEach')}</p>
          )}
        </>
      ) : (
        !stopped &&
        missed.length > 0 && (
          <details>
            <summary>
              {t('recAllMissing')} (<bdi>{missed.length}</bdi>)
            </summary>
            <ul>
              {missed.map((m) => (
                <li key={m.pageUrl}>
                  <a href={m.pageUrl} target="_blank" rel="noreferrer">
                    <bdi>{m.label}</bdi>
                  </a>{' '}
                  <span class="muted">{t(WHY[m.end as keyof typeof WHY])}</span>
                </li>
              ))}
            </ul>
          </details>
        )
      )}
      <div class="ask-acts">
        {phase === 'paused' && (
          <>
            <a
              class="button primary"
              href={`${queue.baseUrl}/my/`}
              target="_blank"
              rel="noreferrer"
            >
              {t('recAllOpen')}
            </a>
            <button key="resume" type="button" onClick={long.resume}>
              {t('handContinue')}
            </button>
          </>
        )}
        {active ? (
          <button
            key="stop"
            type="button"
            onClick={() => {
              long.cancel();
              text.current?.focus();
            }}
          >
            {t('nbStop')}
          </button>
        ) : (
          <>
            {!stopped && again.length > 0 && (
              <button
                key="again"
                type="button"
                onClick={() => void long.startQueue({ ...queue, items: again })}
              >
                {again.length === 1 ? (
                  t('recAllAgainOne')
                ) : (
                  <>
                    {t('recAllAgain')}
                    <bdi>{again.length}</bdi> {t('recCount')}
                  </>
                )}
              </button>
            )}
            <button key="close" type="button" onClick={long.close}>
              {t('jobClose')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function JobBar({ long }: { long: ReturnType<typeof useLongJob> }) {
  const { job } = long;
  const text = useRef<HTMLDivElement>(null);
  // Each new job takes the focus: its panel is gone.
  useEffect(() => text.current?.focus(), [job?.seq]);
  if (long.batch) return <QueueBar key={long.batch.seq} long={long} batch={long.batch} />;
  if (!job) return null;
  const active = running(job);
  const doing = t(job.request.kind === 'sound' ? 'jobSound' : 'jobSmall');
  return (
    <div class={AMBER.includes(job.state) ? 'job-bar amber' : 'job-bar'}>
      {/* Only the start and the result are said, never the percent. */}
      <span class="sr" role="status">
        {active ? doing : said(job)}
      </span>
      <div ref={text} tabIndex={-1}>
        <p>
          <strong>
            <bdi>{job.request.title}</bdi>
          </strong>
        </p>
        <p>{said(job)}</p>
      </div>
      {active && (
        <>
          <progress
            max={1}
            value={job.state === 'working' ? job.done : undefined}
            aria-label={doing}
          />
          <p class="muted">{t('jobKeep')}</p>
        </>
      )}
      <div class="ask-acts">
        {active ? (
          <button
            key="cancel"
            type="button"
            onClick={() => {
              long.cancel();
              text.current?.focus();
            }}
          >
            {t('cancel')}
          </button>
        ) : (
          <>
            {AGAIN.includes(job.state) && (
              <button key="again" type="button" onClick={() => void long.start(job.request)}>
                {t('jobRetry')}
              </button>
            )}
            <button key="close" type="button" onClick={long.close}>
              {t('jobClose')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
