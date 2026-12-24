import { useEffect, useRef, useState } from 'preact/hooks';
import { PREFIX } from '../../lib/courseName';
import { dayWords, israelDay } from '../../lib/israelTime';
import type { Topic } from '../../lib/moodle/topics';
import type { Tracker } from '../../lib/moodle/tracker';
import { t } from '../../lib/page';
import {
  comparePosts,
  dateEnds,
  eventToday,
  filterByDate,
  splitPosts,
  type Block,
  type DateRange,
  type Post,
  type Posts as Content,
  type Tab,
} from '../../lib/tabs';
import { AskButton, AskPanel, type Asking } from './Ask';
import {
  Box,
  Cap,
  ColHead,
  Fold,
  Group,
  mediumDate,
  names,
  Row,
  shortDay,
  Title,
  type Look,
} from './parts';

/** In the order on screen. */
export const TOPICS = [
  ['all', 'topicAll'],
  ['dates', 'topicDates'],
  ['grades', 'topicGrades'],
  ['exams', 'topicPrep'],
  ['review', 'topicReview'],
  ['lessons', 'topicLessons'],
  ['help', 'topicHelp'],
  ['general', 'topicGeneral'],
] as const;
export type Filter = Topic | 'all';

const KEYS = Object.fromEntries(TOPICS) as Record<Filter, string>;

const DATES: [DateRange['choice'], string][] = [
  ['all', 'datesAll'],
  ['3', 'dates3'],
  ['7', 'dates7'],
  ['14', 'dates14'],
  ['month', 'datesMonth'],
  ['dates', 'datesPick'],
];
const ALL_DATES: DateRange = { choice: 'all', from: '', to: '' };

const DATE_FIELDS = [
  ['from', 'dateFrom'],
  ['to', 'dateTo'],
] as const;

/** "Tomorrow · Thu, 24 Dec"; a day that is over has its date only. */
function MarathonDay({ at, now }: { at: number; now: number }) {
  const days = israelDay(at) - israelDay(now);
  const { day } = dayWords(at, now, t('locale'));
  return (
    <>
      {days >= 0 && (
        <>
          {days < 2 ? <span class="pill warn">◷ {day}</span> : day}
          {' · '}
        </>
      )}
      <bdi>{shortDay(at)}</bdi>
    </>
  );
}

function PostRow(props: { post: Post; withTopic: boolean; bold: boolean; now: number }) {
  const { post, withTopic, bold, now } = props;
  const { marathon } = post;
  return (
    <Row
      title={
        <Title
          title={post.title ?? t('newPostLink')}
          url={post.url}
          isNew={post.isNew}
          plain={!bold}
          sub={
            marathon &&
            (marathon.date === undefined ? (
              t('nextDateInPost')
            ) : (
              <>
                {t('marathonOn')} <MarathonDay at={marathon.date} now={now} />.{' '}
                {t('nextMarathonsHint')}
              </>
            ))
          }
        />
      }
      middle={
        withTopic &&
        post.title !== undefined && (
          <>
            <Cap k="colTopic" />
            {t(KEYS[post.topic])}
          </>
        )
      }
      end={
        <span class="muted">
          <Cap k="colPosted" />
          <bdi>{post.at === undefined ? t('dateUnknown') : mediumDate(post.at)}</bdi>
        </span>
      }
    />
  );
}

interface Props {
  look: Look;
  tab: Tab<Content>;
  filter: Filter;
  now: number;
  courses?: Tracker['courses'];
  asking: Asking;
}

export function Posts({ look, tab, filter, now, courses, asking }: Props) {
  const help = filter === 'help';
  const all = tab.blocks.flatMap((block) => block.posts);
  const matching = (post: Post) => filter === 'all' || post.topic === filter;
  // Everything that was new since the page loaded keeps its place, so nothing moves after "seen".
  const held = useRef(new Set<string>()).current;
  for (const post of all) if (post.isNew) held.add(post.key);
  const wasNew = (post: Post) => held.has(post.key);
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);
  const select = useRef<HTMLSelectElement>(null);
  const dated = filterByDate(all, range, now, wasNew);
  const inRange = new Set(dated.shown);
  const inTopic = filterByDate(all.filter(matching), range, now, wasNew);
  const ends = range.choice === 'dates' ? dateEnds(range) : [];
  const hiddenCount = (
    <>
      {t('datesHidden')} <bdi>{inTopic.hidden.length}</bdi>.
    </>
  );
  const clear = (
    <button
      type="button"
      class={inTopic.important ? undefined : 'quiet'}
      onClick={() => {
        setRange(ALL_DATES);
        select.current!.focus();
      }}
    >
      {t('datesClear')}
    </button>
  );
  const compare = comparePosts(now, wasNew);
  let blocks: Block<Content>[] = tab.blocks
    .map((block) => ({
      ...block,
      posts: block.posts.filter((post) => matching(post) && inRange.has(post)).sort(compare),
    }))
    .filter((block) => block.posts.length)
    .sort((a, b) => compare(a.posts[0]!, b.posts[0]!));
  // Below 48rem the topics are one line that scrolls: the chosen one comes into view.
  const topics = useRef<HTMLElement>(null);
  const count = dated.shown.length;
  useEffect(() => {
    const nav = topics.current!;
    // Also when the tab is first shown: a hidden line has no size.
    const watch = new ResizeObserver(() => {
      const chosen = nav.querySelector('[aria-current]')!.getBoundingClientRect();
      const line = nav.getBoundingClientRect();
      // Not `scrollIntoView`, which can move the page.
      nav.scrollBy({ left: chosen.left + chosen.width / 2 - line.left - line.width / 2 });
    });
    watch.observe(nav);
    return () => watch.disconnect();
  }, [filter, count]);
  // Who has a lecturer to ask.
  const askable = new Set<number>();
  if (help) {
    // Every course has a lecturer to ask, except the self-study units.
    const real = (courses ?? []).filter(
      (c) => !(c.fullName ?? c.name).replace(PREFIX, '').startsWith('לומדה'),
    );
    for (const c of real) askable.add(c.id);
    const found = new Set(blocks.map((b) => b.course?.id));
    blocks = [
      ...blocks,
      ...real
        .filter((c) => !found.has(c.id))
        .map((c) => ({ key: String(c.id), course: c, name: c.name, posts: [] })),
    ];
  }
  const checked = (id?: number) => courses?.some((c) => c.id === id && c.posts && !c.postsFailed);
  const allChecked = !!courses?.length && courses.every((c) => checked(c.id));
  const shown = blocks.reduce((sum, b) => sum + b.posts.length, 0);

  return (
    <>
      {courses === undefined && <Box text="coursesNotLoaded" />}
      <nav ref={topics} class="bar topics" aria-label={t('topics')}>
        {TOPICS.map(([topic, key]) => {
          const n = dated.shown.filter((post) => topic === 'all' || post.topic === topic).length;
          return (
            <a
              key={topic}
              class="chip"
              href={topic === 'all' ? '#posts' : `#posts/${topic}`}
              aria-current={filter === topic ? 'true' : undefined}
            >
              {t(key)}
              {n > 0 && <bdi>{n}</bdi>}
            </a>
          );
        })}
      </nav>
      <div class="dates">
        <label class="filter">
          {t('postsDate')}
          <select
            ref={select}
            value={range.choice}
            onChange={(e) =>
              setRange({ ...range, choice: e.currentTarget.value as DateRange['choice'] })
            }
          >
            {DATES.map(([value, key]) => (
              <option key={value} value={value}>
                {t(key)}
              </option>
            ))}
          </select>
        </label>
        {range.choice === 'dates' &&
          DATE_FIELDS.map(([end, key]) => (
            <label key={end} class="filter">
              {t(key)}
              <input
                type="date"
                value={range[end]}
                onInput={(e) => setRange({ ...range, [end]: e.currentTarget.value })}
              />
            </label>
          ))}
        {inTopic.hidden.length > 0 && !inTopic.important && (
          <span class="muted">
            {hiddenCount} {clear}
          </span>
        )}
      </div>
      {/* The browser shows the fields in its own language. */}
      {ends.some((at) => at !== undefined) && (
        <p class="muted range">
          {DATE_FIELDS.map(([, key], i) =>
            ends[i] === undefined ? null : (
              <span key={key}>
                {t(key)} <bdi>{mediumDate(ends[i])}</bdi>{' '}
              </span>
            ),
          )}
        </p>
      )}
      {inTopic.important && (
        <div class="notice dates-notice">
          <p>
            {hiddenCount} {t('datesImportant')}
          </p>
          {clear}
        </div>
      )}
      <p class="sr" role="status">
        {t('searchCount')} {shown}
      </p>
      {blocks.length > 0 && (
        <ColHead titles={['colPost', filter === 'all' ? 'colTopic' : '', 'colPosted']} />
      )}
      {blocks.map((block) => {
        const { visible, older } = dated.filtering
          ? { visible: block.posts, older: [] }
          : splitPosts(block.posts, now, wasNew);
        const hiddenHere = inTopic.hidden.some((post) =>
          tab.blocks.find((b) => b.key === block.key)?.posts.includes(post),
        );
        const rows = (list: Post[]) => (
          <ul>
            {list.map((post) => (
              <PostRow
                key={post.key}
                post={post}
                withTopic={filter === 'all'}
                bold={wasNew(post) || eventToday(post, now)}
                now={now}
              />
            ))}
          </ul>
        );
        const { course } = block;
        const ask = course && askable.has(course.id) ? course : undefined;
        return (
          <Group
            key={block.key}
            look={look}
            course={course}
            name={block.name}
            aside={ask && <AskButton course={ask} asking={asking} />}
          >
            {ask && <AskPanel look={look} course={ask} asking={asking} />}
            {help && course && !checked(course.id) && (
              <p class="muted line">{t('postsNotChecked')}</p>
            )}
            {visible.length > 0
              ? rows(visible)
              : help &&
                checked(course?.id) && (
                  <p class="muted line">{t(hiddenHere ? 'datesEmpty' : 'topicEmpty')}</p>
                )}
            {older.length > 0 && (
              <Fold
                label={t('postsOlder')}
                count={older.length}
                fresh={older.filter((p) => p.isNew).length}
              >
                {rows(older)}
              </Fold>
            )}
          </Group>
        );
      })}
      {!blocks.length && inTopic.hidden.length > 0 && <Box text="datesEmpty" />}
      {!blocks.length && !inTopic.hidden.length && allChecked && (
        <Box text={filter === 'all' || !all.length ? 'postsEmpty' : 'topicEmpty'} />
      )}
      {!blocks.length && !inTopic.hidden.length && !!courses?.length && !allChecked && (
        <Box text="postsEmptyPartial" />
      )}
      {courses !== undefined && (
        <div class="foot">
          <p class="muted">
            {/* The help view already gives each course a block that says so. */}
            {!help && all.some(matching) && tab.empty.length > 0 && (
              <>
                {t('postsNone')} {names(tab.empty)}.{' '}
              </>
            )}
            {t('topicHint')}
          </p>
        </div>
      )}
    </>
  );
}
