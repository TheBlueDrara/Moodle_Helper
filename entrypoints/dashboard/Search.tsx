import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ErrorNotice } from '../../components/Page';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import {
  courseUrl,
  readSearchList,
  search,
  type Hit,
  type SearchList,
  type SearchResult,
} from '../../lib/moodle/search';
import { t } from '../../lib/page';
import { YEDION_LOGIN } from '../../lib/yedion/yedion';
import { Cap, ColHead, CourseLink, fullDate, Group, Row, Title, type Look } from './parts';

const FRESH = 10 * 60_000;
const TYPES = 'course assign quiz resource folder page url forum zoom questionnaire'.split(' ');
export const typeKey = (module = '') => {
  const type = module === 'feedback' ? 'questionnaire' : module;
  return `type_${TYPES.includes(type) ? type : 'other'}`;
};

/** Also without a type it keeps its width, so that what is beside it stays in line. */
export const type = (module?: string) => <span class="muted">{module && t(typeKey(module))}</span>;

export const inSection = (name?: string) =>
  name && (
    <>
      <Cap k="colSection" />
      <bdi>{name}</bdi>
    </>
  );

type Found = NonNullable<ReturnType<typeof search>>;

/** The hits as the files are laid out: by course, the course of the best hit first. */
function Results({ look, found }: { look: Look; found: Found }) {
  const courses = new Map<number, { course: Hit['course']; named?: true; hits: Hit[] }>();
  for (const hit of found.items) {
    let group = courses.get(hit.course.id);
    if (!group) courses.set(hit.course.id, (group = { course: hit.course, hits: [] }));
    // The course itself needs no row: its heading is the link.
    if (hit.module === 'course') group.named = true;
    else group.hits.push(hit);
  }
  return (
    <>
      {found.items.some((hit) => hit.module !== 'course') && (
        <ColHead titles={['colName', 'colSection', 'colType']} />
      )}
      {found.screens.length > 0 && (
        <section class="group none">
          <div class="name">
            <h2>{t('settingsYedion')}</h2>
          </div>
          <div class="body">
            <ul>
              {found.screens.map((screen) => (
                <Row
                  key={screen.name}
                  title={
                    <Title
                      title={screen.name}
                      url={YEDION_LOGIN}
                      sub={
                        <>
                          {t('searchPath')}{' '}
                          <bdi dir="rtl" lang="he">
                            {screen.path}
                          </bdi>
                        </>
                      }
                    />
                  }
                />
              ))}
            </ul>
          </div>
        </section>
      )}
      {[...courses.values()].map(({ course, named, hits }) => (
        <Group key={course.id} look={look} course={course} name={course.name}>
          {named && <p class="muted line">{t('searchCourseHit')}</p>}
          <ul>
            {hits.map((hit) => (
              <Row
                key={hit.key}
                title={
                  <Title
                    title={hit.name}
                    url={hit.url}
                    sub={hit.url === courseUrl(look.baseUrl, course.id) && t('searchOpensCourse')}
                  />
                }
                middle={inSection(hit.section)}
                end={type(hit.module)}
              />
            ))}
          </ul>
        </Group>
      ))}
    </>
  );
}

/** The list of items in the courses, shared by the search and the files. */
export function useSearchList(baseUrl: string) {
  const [list, setList] = useState<SearchList>();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(false);
  const busy = useRef<Promise<boolean> | undefined>(undefined);

  useEffect(() => {
    void readSearchList(baseUrl).then((saved) => setList((current) => current ?? saved));
  }, [baseUrl]);

  /**
   * Unless `force`, only when the saved list is a few minutes old.
   * Resolves to whether there is nothing wrong; a second call waits for the first.
   */
  const load = useCallback(
    (force: boolean) =>
      (busy.current ??= (async () => {
        const saved = await readSearchList(baseUrl);
        if (!force && saved && Date.now() - saved.at <= FRESH) return true;
        setLoading(true);
        setError(undefined);
        let worked = false;
        try {
          const result: SearchResult = await browser.runtime.sendMessage('index');
          worked = result.ok;
          if (result.ok) setList(result.list);
          else setError(result.error);
        } catch {
          setError('UNEXPECTED_SHAPE');
        }
        setLoading(false);
        return worked;
      })().finally(() => (busy.current = undefined))),
    [baseUrl],
  );

  return { list, error, loading, load };
}

interface Props {
  look: Look;
  files: ReturnType<typeof useSearchList>;
  /** The list's courses, with the names to show. */
  courses: (SearchList['courses'][number] & { fullName?: string })[];
  /** At the end of the line under the search. */
  extra?: ComponentChildren;
  /** The list that the results stand in for. It stays mounted: open folds and typed notes. */
  children?: ComponentChildren;
}

export function Search({ look, files, courses, extra, children }: Props) {
  const { list, error, loading, load } = files;
  const { baseUrl } = look;
  // The query is only ever here: it is never saved.
  const [query, setQuery] = useState('');
  const results = useRef<HTMLDivElement>(null);

  const found = search(query, baseUrl, courses);
  const failed = courses.filter((c) => c.failed);
  // The date and the button only when there is something to mend.
  const stale = !!error || failed.length > 0 || (!!list && Date.now() - list.at > 86_400_000);
  // Once shown it stays, or the pressed button would go from under the focus.
  const mend = useRef(false);
  mend.current ||= stale;
  // Nothing could be loaded: that is not the same as finding nothing.
  const nothing = !list || (list.at === 0 && failed.length > 0);
  const count = found ? found.screens.length + found.items.length : 0;
  // Without an answer yet, or without a list to search, the files stay.
  const searching = count > 0 || (!!found && !nothing && !loading);
  let status = '';
  if (loading && (!list || (found && !count))) status = t('searchLoading');
  else if (found && count) {
    status = found.capped ? t('searchCapped') : `${t('searchCount')} ${count}`;
  } else if (found && !nothing) status = t('searchNone');

  return (
    <>
      <form
        role="search"
        class="search"
        onSubmit={(e) => {
          e.preventDefault();
          // Never opens it: opening can mark it as done in Moodle.
          const { current } = results;
          (
            current?.querySelector<HTMLElement>('.row a') ?? current?.querySelector('h2 a')
          )?.focus();
        }}
      >
        <div class="bar">
          <label for="q">{t('searchLabel')}</label>
          <input
            id="q"
            type="search"
            dir="auto"
            autocomplete="off"
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
            onFocus={() => void load(false)}
          />
        </div>
        {(mend.current || (extra && !searching)) && (
          <div class="muted search-foot">
            {mend.current && (
              <>
                {!!list?.at && (
                  <>
                    {t('searchListFrom')} <bdi>{fullDate(list.at)}</bdi>
                  </>
                )}
                <button type="button" aria-disabled={loading} onClick={() => void load(true)}>
                  {t(loading ? 'loading' : 'searchUpdate')}
                </button>
              </>
            )}
            {!searching && extra}
          </div>
        )}
        <p role="status" class="muted">
          {status}
        </p>
        {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!nothing} />}
        {failed.length > 0 && (
          <div class="notice">
            <p>{t(nothing ? 'searchAllFailed' : 'searchNotChecked')}</p>
            {!nothing && (
              <ul>
                {failed.map((course) => (
                  <li key={course.id}>
                    <CourseLink look={look} course={course} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {found && count > 0 && (
          <div class="search-results" ref={results}>
            <Results look={look} found={found} />
          </div>
        )}
      </form>
      <div class="files-list" hidden={searching}>
        {children}
      </div>
    </>
  );
}
