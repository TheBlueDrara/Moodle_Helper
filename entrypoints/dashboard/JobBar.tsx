/**
 * The one long job (the smaller copy, or the sound) and its bar at the bottom of the window
 * (docs/VIDEO.md). The state lives in `App`, so it goes on over every tab.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  LIMIT,
  megabytes,
  minutesLeft,
  PORT,
  type Kind,
  type Note,
  type Start,
} from '../../lib/moodle/videoRate';
import { t } from '../../lib/page';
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
        | 'unsupported';
    };
type State = Ended | { state: 'reading' } | { state: 'working'; done: number; left?: number };
type Job = State & { request: Request; seq: number };

const running = (job?: State) => job?.state === 'reading' || job?.state === 'working';

export function useLongJob() {
  const [job, setJob] = useState<Job>();
  /** Stops the job that runs now. */
  const stop = useRef<(() => void) | undefined>(undefined);
  const trigger = useRef<HTMLElement | undefined>(undefined);
  const seq = useRef(0);

  const active = running(job);
  useEffect(() => {
    if (!active) return;
    const ask = (event: Event) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [active]);

  async function work(request: Request, show: (state: State) => void, cancelled: Promise<Ended>) {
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
        const start: Start = { kind, url: video.url, name, limit: LIMIT };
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
        const end = await getVideo(pageUrl, fullName, () => over);
        if (end !== 'started') return { state: end };
        return { state: 'small', bytes: note.bytes };
      }
      if (note.type === 'done') {
        later = true;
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

  async function start(request: Request, from?: HTMLElement) {
    if (stop.current) return;
    trigger.current = from ?? trigger.current;
    const n = ++seq.current;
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
    running: active,
    start,
    cancel: () => stop.current?.(),
    close() {
      setJob(undefined);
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
        }[job.state],
      );
  }
}

const AMBER = ['over', 'tooLong', 'failed', 'closed', 'page', 'noVideo', 'noSound', 'unsupported'];
const AGAIN = ['failed', 'closed', 'page'];

export function JobBar({ long }: { long: ReturnType<typeof useLongJob> }) {
  const { job } = long;
  const text = useRef<HTMLDivElement>(null);
  // Each new job takes the focus: its panel is gone.
  useEffect(() => text.current?.focus(), [job?.seq]);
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
