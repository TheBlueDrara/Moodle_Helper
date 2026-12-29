/** The recordings tab (docs/VIDEO.md): read when the tab is opened, nothing saved. */
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { ErrorNotice } from '../../components/Page';
import { israelDate } from '../../lib/israelTime';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import {
  listUrl,
  readCourse,
  type Problem,
  type Recording,
  type View,
} from '../../lib/moodle/recordings';
import { VIDEO_ORIGIN, videoName } from '../../lib/moodle/videoFile';
import { estimate, pickLink, queueNames, type Quality } from '../../lib/moodle/videoQueue';
import { t } from '../../lib/page';
import { filterByDate, type Course } from '../../lib/tabs';
import { ALL_DATES, DateLine, DateStatus } from './DateFilter';
import { getVideo, type VideoEnd } from './getVideo';
import type { useLongJob } from './JobBar';
import { Box, Cap, ColHead, CourseCard, fullDate, Notice, Row, Title, type Look } from './parts';

/** `tried`: an update failed, and this is what was read before it. */
type Result = Awaited<ReturnType<typeof readCourse>> & { tried?: Problem };
type Results = Record<number, Result>;

/** Whether an update must not replace what was read before. */
function keepOld(old: Result | undefined, next: Result) {
  if (!old || !next.problem) return false;
  if (old.problem) return old.rows.length > 0 && !next.rows.length;
  // "No recordings" does not stand once the page has changed.
  return old.rows.length > 0 || next.problem !== 'changed';
}

function useRecordings(baseUrl: string, open: boolean, ids: number[]) {
  const [results, setResults] = useState<Results>({});
  const [progress, setProgress] = useState<{ now: number; of: number }>();
  const [at, setAt] = useState<number>();
  const have = useRef<Results>({});
  const running = useRef(false);
  const gone = useRef(false);
  // A new Moodle address mounts a new page: the old reading must not go on.
  useEffect(() => () => void (gone.current = true), []);

  async function read(wanted: number[]) {
    if (running.current || !wanted.length) return;
    running.current = true;
    let kept = false;
    let worked = false;
    let out = false;
    for (const [i, id] of wanted.entries()) {
      setProgress({ now: i + 1, of: wanted.length });
      const next: Result = out
        ? { rows: [], problem: 'loggedOut' }
        : await readCourse(baseUrl, id, () => gone.current);
      if (gone.current) return;
      out = next.problem === 'loggedOut';
      if (!next.problem) worked = true;
      const old = have.current[id];
      const keep = keepOld(old, next);
      kept ||= keep;
      have.current = { ...have.current, [id]: keep ? { ...old!, tried: next.problem } : next };
      setResults(have.current);
    }
    if (worked && !kept) setAt(Date.now());
    setProgress(undefined);
    running.current = false;
  }

  const unread = () => ids.filter((id) => !have.current[id]);
  // `progress`: a course that was added during a reading is read after it. What is unread is asked
  // inside the effect, which may run only after a reading has ended.
  useEffect(() => {
    if (open) void read(unread());
  }, [open, ids.join(), !progress]);

  return { results, progress, at, update: () => void read(ids) };
}

const sameYear = (at: number) =>
  israelDate(at, 'en', { year: 'numeric' }) === israelDate(Date.now(), 'en', { year: 'numeric' });

const day = (at: number, weekday?: 'short') =>
  israelDate(at, t('locale'), {
    weekday,
    day: 'numeric',
    month: 'short',
    year: sameYear(at) ? undefined : 'numeric',
  });

function minutes(seconds?: number) {
  if (seconds === undefined) return '';
  if (seconds < 60) return t('recUnderMinute');
  const n = Math.round(seconds / 60);
  return n === 1 ? t('recMinuteOne') : `${n} ${t('recMinutes')}`;
}

const titleOf = (r: Recording) => (r.day === undefined ? r.name : day(r.day, 'short'));

const viewWords = (view: Recording['links'][number]['view']) =>
  t(view === 'shared' ? 'recShared' : view === 'active' ? 'recActive' : 'recVideo');

type Link = Recording['links'][number] & { url: string };
const linksOf = (r: Recording) => r.links.filter((l): l is Link => !!l.url);

const nameOf = (r: Recording, course: Course, link: Link, small?: boolean) => [
  course.name,
  // Noon in Israel, so the same date in UTC.
  r.day === undefined ? r.name : new Date(r.day).toISOString().slice(0, 10),
  link.view && viewWords(link.view),
  small ? t('recSuffixSmall') : undefined,
];

/** The one download that was asked for: its lesson, by the first link, and where it stands. */
interface Job {
  key: string;
  step: 'access' | 'choose' | 'working' | 'refused' | VideoEnd;
  /** The video page that was tried. */
  page?: string;
}

function useDownload(long: ReturnType<typeof useLongJob>) {
  const [job, setJob] = useState<Job>();
  const running = useRef(false);
  const trigger = useRef<HTMLElement | undefined>(undefined);

  async function run(r: Recording, course: Course, link: Link) {
    if (running.current) return;
    running.current = true;
    const key = linksOf(r)[0]!.url;
    setJob({ key, step: 'working' });
    trigger.current?.focus();
    const name = videoName(nameOf(r, course, link));
    const step = await getVideo(link.url, name);
    setJob({ key, step, page: link.url });
    running.current = false;
  }

  const choose = (r: Recording) => setJob({ key: linksOf(r)[0]!.url, step: 'choose' });

  return {
    job,
    long,
    start(r: Recording, course: Course, link: Link, quality: Quality) {
      if (quality === 'full') return void run(r, course, link);
      const sound = quality === 'sound';
      setJob(undefined);
      void long.start(
        {
          kind: quality,
          title: `${course.name} · ${titleOf(r)}`,
          pageUrl: link.url,
          name: videoName(nameOf(r, course, link, !sound), sound ? 'm4a' : 'mp4'),
          fullName: videoName(nameOf(r, course, link)),
        },
        trigger.current,
      );
    },
    async press(r: Recording, course: Course, button: HTMLElement) {
      if (running.current) return;
      trigger.current = button;
      if (await browser.permissions.contains({ origins: [VIDEO_ORIGIN] })) choose(r);
      else setJob({ key: linksOf(r)[0]!.url, step: 'access' });
    },
    async allow(r: Recording) {
      // Straight from the press, or Chrome refuses to ask.
      const ok = await browser.permissions.request({ origins: [VIDEO_ORIGIN] }).catch(() => false);
      if (ok) choose(r);
      else setJob({ key: linksOf(r)[0]!.url, step: 'refused' });
    },
    cancel() {
      setJob(undefined);
      trigger.current?.focus();
    },
  };
}

const SAID = {
  working: 'recWorking',
  started: 'recStarted',
  refused: 'recRefused',
  page: 'recNoPage',
  noVideo: 'recNoVideo',
  failed: 'recFailed',
  access: 'recAccess',
};

const HINTS = { full: 'recHintFull', small: 'recHintSmall', sound: 'recHintSound' };

/** The panel under the row: the quality, the view when there are two, and the start. */
function Choose(props: { r: Recording; course: Course; download: ReturnType<typeof useDownload> }) {
  const { r, course, download } = props;
  const links = linksOf(r);
  const [quality, setQuality] = useState<Quality>('full');
  const [view, setView] = useState(0);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus(), []);
  const hint = useId();
  const wait = useId();
  // A queue of a whole course takes everything, full quality too.
  const busy = download.long.batching || (quality !== 'full' && download.long.running);
  return (
    <div class="video-job" onKeyDown={(e) => e.key === 'Escape' && download.cancel()}>
      <div class="video-choice">
        <label>
          {t('recQuality')}
          <select
            ref={first}
            value={quality}
            aria-describedby={hint}
            onChange={(e) => setQuality(e.currentTarget.value as Quality)}
          >
            <option value="full">{t('recFull')}</option>
            <option value="small">{t('recSmall')}</option>
            <option value="sound">{t('recSound')}</option>
          </select>
        </label>
        <p id={hint} class="muted">
          {t(HINTS[quality])}
        </p>
        {links.length > 1 && (
          <label>
            {t('recView')}
            <select value={view} onChange={(e) => setView(Number(e.currentTarget.value))}>
              {links.map((l, i) => (
                <option key={l.url} value={i}>
                  {viewWords(l.view)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {busy && <p id={wait}>{t('recBusy')}</p>}
      <div class="ask-acts">
        <button
          type="button"
          class="primary"
          aria-disabled={busy}
          aria-describedby={busy ? wait : undefined}
          onClick={() => !busy && download.start(r, course, links[view]!, quality)}
        >
          {t('recStart')}
        </button>
        <button type="button" onClick={download.cancel}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

/** Under the lesson's row: the question, or what became of the press. */
function Download(props: {
  r: Recording;
  course: Course;
  job: Job;
  download: ReturnType<typeof useDownload>;
}) {
  const { r, course, job, download } = props;
  const { step } = job;
  const said = useId();
  const asks = step === 'access';
  const focus = (button: HTMLButtonElement | null) => button?.focus();
  const link = step === 'refused' ? linksOf(r)[0]!.url : job.page;
  if (step === 'choose') return <Choose r={r} course={course} download={download} />;
  return (
    <div class="video-job" onKeyDown={(e) => e.key === 'Escape' && asks && download.cancel()}>
      <p id={said} role="status">
        {t(SAID[step as keyof typeof SAID])}
      </p>
      {asks && (
        <div class="ask-acts">
          <button
            type="button"
            class="primary"
            ref={focus}
            aria-describedby={said}
            onClick={() => void download.allow(r)}
          >
            {t('handContinue')}
          </button>
          <button type="button" onClick={download.cancel}>
            {t('cancel')}
          </button>
        </div>
      )}
      {link && step !== 'started' && (
        <a href={link} target="_blank" rel="noreferrer">
          {t('recOpenVideo')}
        </a>
      )}
    </div>
  );
}

/** Asked in one press, before anything else, or Chrome refuses. */
const ACCESS = { permissions: ['downloads' as const], origins: [VIDEO_ORIGIN] };

/** The line of a recording in the queue's list: what tells it from the others. */
const labelOf = (r: Recording) =>
  [
    titleOf(r),
    r.day === undefined && r.at !== undefined && `${t('recUploaded')} ${day(r.at)}`,
    minutes(r.length),
    // "קבוצה 2" stays on one line.
    r.group.replaceAll(' ', '\u00a0'),
  ]
    .filter(Boolean)
    .join(' · ');

/** The panel of a course's card: which recordings, in what quality, all one after another. */
function AllPanel(props: {
  course: Course;
  /** What the date filter shows, and how many the course has. */
  rows: Recording[];
  total: number;
  filtering: boolean;
  baseUrl: string;
  long: ReturnType<typeof useLongJob>;
  close: () => void;
}) {
  const { course, rows, long, close } = props;
  const [off, setOff] = useState<string[]>([]);
  const [quality, setQuality] = useState<Quality>('full');
  const [view, setView] = useState<View>('shared');
  const [said, setSaid] = useState<'recAllPick' | 'nbRefused'>();
  const [allowed, setAllowed] = useState(true);
  const touched = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const wait = useId();
  useEffect(() => {
    title.current?.focus();
    void browser.permissions.contains(ACCESS).then(setAllowed);
  }, []);
  const usable = rows.filter((r) => linksOf(r).length);
  const cant = rows.filter((r) => !linksOf(r).length);
  const key = (r: Recording) => linksOf(r)[0]!.url;
  const chosen = usable.filter((r) => !off.includes(key(r)));
  const two = chosen.filter((r) => linksOf(r).length > 1).length;
  const tick = (keys: string[], on: boolean) => {
    touched.current = true;
    setSaid(undefined);
    setOff((old) => (on ? old.filter((k) => !keys.includes(k)) : [...old, ...keys]));
  };

  async function start() {
    if (long.running) return;
    if (!chosen.length) {
      setSaid('recAllPick');
      list.current?.querySelector('input')?.focus();
      return;
    }
    // First: nothing may be awaited before it.
    const asked = browser.permissions.request(ACCESS);
    if (!(await asked.catch(() => false))) return setSaid('nbRefused');
    const picked = chosen.map((r) => ({ r, link: pickLink(r.links, sound ? 'shared' : view)! }));
    const names = (small: boolean) =>
      queueNames(
        picked.map(({ r, link }) => ({ parts: nameOf(r, course, link, small), group: r.group })),
        sound ? 'm4a' : 'mp4',
      );
    const full = names(false);
    const own = quality === 'small' ? names(true) : full;
    close();
    void long.startQueue(
      {
        kind: quality,
        course: course.name,
        baseUrl: props.baseUrl,
        items: picked.map(({ r, link }, i) => ({
          label: labelOf(r),
          pageUrl: link.url,
          name: own[i]!,
          fullName: full[i]!,
        })),
      },
      document.querySelector<HTMLElement>(`[data-at="rec-all-${course.id}"]`) ?? undefined,
    );
  }
  const sound = quality === 'sound';

  return (
    <div
      class="panelbox hand-in nb rec-all"
      onKeyDown={(e) => e.key === 'Escape' && !touched.current && close()}
    >
      <h3 class="ask-title" ref={title} tabIndex={-1}>
        {t('recAllButton')}
      </h3>
      <div class="video-choice">
        <label>
          {t('recQuality')}
          <select value={quality} onChange={(e) => setQuality(e.currentTarget.value as Quality)}>
            <option value="full">{t('recFull')}</option>
            <option value="small">{t('recSmall')}</option>
            <option value="sound">{t('recSound')}</option>
          </select>
        </label>
        {!sound && two > 0 && (
          <label>
            {t('recView')}
            <select value={view} onChange={(e) => setView(e.currentTarget.value as View)}>
              <option value="shared">{t('recShared')}</option>
              <option value="active">{t('recActive')}</option>
            </select>
          </label>
        )}
        {!sound && two > 0 && two < chosen.length && <p class="muted">{t('recAllOneView')}</p>}
      </div>
      <fieldset>
        <legend>{t('nbWhat')}</legend>
        {props.filtering && (
          <p class="muted">
            {t('recAllFiltered')} <bdi>{rows.length}</bdi> {t('recOf')} <bdi>{props.total}</bdi>{' '}
            {t('recCount')}.
          </p>
        )}
        <label class="nb-tick">
          <input
            type="checkbox"
            checked={usable.length > 0 && chosen.length === usable.length}
            onChange={(e) => tick(usable.map(key), e.currentTarget.checked)}
          />
          <span>
            {t('nbAll')} (<bdi>{usable.length}</bdi>)
          </span>
        </label>
        <div class="nb-files" ref={list}>
          {usable.map((r) => (
            <label key={key(r)} class="nb-tick">
              <input
                type="checkbox"
                checked={!off.includes(key(r))}
                onChange={(e) => tick([key(r)], e.currentTarget.checked)}
              />
              <bdi>{labelOf(r)}</bdi>
            </label>
          ))}
        </div>
      </fieldset>
      {cant.length > 0 && (
        <details>
          <summary>
            {t('nbCant')} (<bdi>{cant.length}</bdi>)
          </summary>
          <ul>
            {cant.map((r, i) => (
              <li key={i}>
                <bdi>{labelOf(r)}</bdi>
                <span class="muted nb-why">{t('recNoLink')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p aria-live="polite">
        {estimate(
          quality,
          chosen.map((r) => r.length),
        )}
      </p>
      {!allowed && <p class="muted">{t('recAllAccess')}</p>}
      {said && (
        <p class="field-error" role="alert">
          {t(said)}
        </p>
      )}
      {long.running && <p id={wait}>{t('recBusy')}</p>}
      <div class="ask-acts">
        <button
          type="button"
          class="primary"
          aria-disabled={long.running}
          aria-describedby={long.running ? wait : undefined}
          onClick={(e) => e.detail > 1 || void start()}
        >
          {!chosen.length ? (
            t('nbGet')
          ) : chosen.length === 1 ? (
            t('recAllGetOne')
          ) : (
            <>
              {t('nbGetMany')} <bdi>{chosen.length}</bdi> {t('recCount')}
            </>
          )}
        </button>
        <button type="button" onClick={close}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

function row(r: Recording, i: number, course: Course, download: ReturnType<typeof useDownload>) {
  const title = titleOf(r);
  const first = linksOf(r)[0]?.url;
  const job = first && download.job?.key === first ? download.job : undefined;
  const under = [
    r.day === undefined && r.at !== undefined && `${t('recUploaded')} ${day(r.at)}`,
    minutes(r.length),
    r.group,
  ].filter(Boolean);
  return (
    <Row
      key={i}
      title={<Title title={title} sub={under.length > 0 && <bdi>{under.join(' · ')}</bdi>} />}
      middle={
        <>
          <Cap k="colWatch" />
          {r.links.map(({ view, url }, j) => {
            const words = viewWords(view);
            return url ? (
              <a
                key={j}
                href={url}
                target="_blank"
                rel="noreferrer"
                aria-label={[`${words}: ${title}`, minutes(r.length)].filter(Boolean).join(', ')}
              >
                {words}
              </a>
            ) : (
              <span key={j}>
                {r.links.length > 1 && `${words}: `}
                {t('recNoLink')}{' '}
              </span>
            );
          })}
        </>
      }
      end={
        first && (
          <>
            <button
              type="button"
              aria-disabled={download.job?.step === 'working'}
              aria-expanded={job?.step === 'choose'}
              aria-label={[`${t('recDownload')}: ${title}`, minutes(r.length)]
                .filter(Boolean)
                .join(', ')}
              onClick={(e) => void download.press(r, course, e.currentTarget)}
            >
              {t('recDownload')}
            </button>
          </>
        )
      }
      under={job && <Download r={r} course={course} job={job} download={download} />}
    />
  );
}

export function Recordings(props: {
  look: Look;
  courses?: Course[];
  /** The tracker loaded. */
  loaded: boolean;
  /** This tab is the one on screen. */
  open: boolean;
  /** What the notice above the tabs already says. */
  appError?: MoodleErrorCode;
  long: ReturnType<typeof useLongJob>;
}) {
  const { look, courses = [], loaded, open, appError } = props;
  const ids = courses.map((c) => c.id);
  const { results, progress, at, update } = useRecordings(look.baseUrl, open, ids);
  const opened = useRef(new Set<string>()).current;
  const download = useDownload(props.long);
  /** The course whose "all recordings" panel is open. */
  const [panel, setPanel] = useState<number>();
  const closePanel = (id: number) => {
    setPanel(undefined);
    document.querySelector<HTMLElement>(`[data-at="rec-all-${id}"]`)?.focus();
  };
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);

  const all = courses.flatMap((c) => results[c.id]?.rows ?? []);
  const result = filterByDate(all, range, Date.now(), 'back', (r) => ({ at: r.at, isNew: false }));
  const { filtering } = result;
  const inRange = new Set(result.shown);
  const complete = courses.every((c) => results[c.id] && !results[c.id]!.problem);
  const hit = (problem: Problem) =>
    courses.filter((c) => [results[c.id]?.problem, results[c.id]?.tried].includes(problem));
  const changed = hit('changed');
  const loggedOut = hit('loggedOut').length > 0;
  const kept = courses.some((c) => results[c.id]?.tried);

  function card(course: Course) {
    const read = results[course.id];
    const rows = read?.rows.filter((r) => inRange.has(r)) ?? [];
    // Under a filter, only a course that was not read in full stays without rows.
    if (filtering && read && !read.problem && !rows.length) return null;
    const latest = rows[0];
    const line = (text: string) => <span class="card-line muted">{t(text)}</span>;
    const pill = (text: string) => (
      <span class="card-line">
        <span class="pill warn">{t(text)}</span>
      </span>
    );
    return (
      <CourseCard
        key={course.id}
        look={look}
        course={course}
        name={course.name}
        id={String(course.id)}
        opened={opened}
        lines={
          !read ? (
            line('loading')
          ) : !read.rows.length ? (
            read.problem ? (
              pill('courseNotLoaded')
            ) : (
              line('recNoneCourse')
            )
          ) : (
            <>
              <span class="card-line">
                <span class="muted">
                  {rows.length === 1 ? t('recCountOne') : `${rows.length} ${t('recCount')}`}
                </span>
              </span>
              {latest && (
                <span class="card-next shut">
                  {t('recLast')}{' '}
                  <bdi>
                    {latest.day === undefined
                      ? [latest.at !== undefined && day(latest.at), latest.name]
                          .filter(Boolean)
                          .join(' · ')
                      : day(latest.day, 'short')}
                  </bdi>
                </span>
              )}
              {read.problem && pill('recPartly')}
            </>
          )
        }
      >
        {(rows.length > 0 || panel === course.id) && (
          <>
            {(panel === course.id || rows.filter((r) => linksOf(r).length).length > 1) && (
              <p class="line">
                <button
                  type="button"
                  data-at={`rec-all-${course.id}`}
                  aria-label={`${t('recAllButton')}: ${course.name}`}
                  aria-expanded={panel === course.id}
                  onClick={(e) => {
                    if (e.detail > 1) return;
                    // While something long runs, its bar is what there is to see.
                    if (props.long.running) return props.long.focus();
                    setPanel(panel === course.id ? undefined : course.id);
                  }}
                >
                  {t('recAllButton')}
                </button>
              </p>
            )}
            {panel === course.id && (
              <AllPanel
                course={course}
                rows={rows}
                total={read?.rows.length ?? 0}
                filtering={filtering}
                baseUrl={look.baseUrl}
                long={props.long}
                close={() => closePanel(course.id)}
              />
            )}
            {rows.length > 0 && <ul>{rows.map((r, i) => row(r, i, course, download))}</ul>}
          </>
        )}
      </CourseCard>
    );
  }

  if (!courses.length) return <Box text={loaded ? 'noCourses' : 'coursesNotLoaded'} />;
  return (
    <>
      {loggedOut && appError !== 'NOT_LOGGED_IN' && (
        <ErrorNotice error="NOT_LOGGED_IN" baseUrl={look.baseUrl} saved={all.length > 0} />
      )}
      {kept && !progress && !loggedOut && <Notice text="recUpdateFailed" />}
      {changed.length > 0 && (
        <Notice text="recChanged">
          {t('recOpenList')}:{' '}
          {changed.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <a
                href={listUrl(look.baseUrl, c.id)}
                target="_blank"
                rel="noreferrer"
                aria-label={`${t('recOpenList')}: ${c.name}`}
              >
                <bdi>{c.name}</bdi>
              </a>
            </span>
          ))}
        </Notice>
      )}
      <div class="read-line">
        {/* Only the start and the end are said, not every course. */}
        <span class="sr" role="status">
          {progress ? t('loading') : at !== undefined && t('recDone')}
        </span>
        <span class="muted">
          {progress ? (
            <>
              {t('recLoading')} <bdi>{progress.now}</bdi> {t('recOf')} <bdi>{progress.of}</bdi>{' '}
              {t('recCourses')}
            </>
          ) : (
            at !== undefined && (
              <>
                {t('recReadAt')} <bdi>{fullDate(at)}</bdi>
              </>
            )
          )}
        </span>
        {/* Not `disabled`, which would lose the focus. */}
        <button type="button" aria-disabled={!!progress} onClick={update}>
          {t('recUpdate')}
        </button>
      </div>
      <DateStatus filtering={filtering} count={result.shown.length} />
      <DateLine
        label="recDate"
        direction="back"
        range={range}
        onChange={setRange}
        result={result}
      />
      {complete && !all.length ? (
        <Box text="recNone" />
      ) : (
        <>
          {filtering && complete && !result.shown.length && <Box text="datesEmpty" />}
          <ColHead titles={['colRecording', 'colWatch', 'colDownload']} />
          <div class="cards">{courses.map(card)}</div>
          {all.length > 0 && (
            <div class="foot">
              <p class="muted">{t('recAbout')}</p>
              <p class="muted">{t('recStudy')}</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
