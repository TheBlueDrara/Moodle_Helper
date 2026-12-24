import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ErrorNotice } from '../../components/Page';
import type { MoodleErrorCode } from '../../lib/moodle/moodleClient';
import {
  courseUrl,
  readSearchList,
  search,
  type SearchList,
  type SearchResult,
} from '../../lib/moodle/search';
import { t } from '../../lib/page';
import { YEDION_LOGIN } from '../../lib/yedion/yedion';
import { CourseLink, fullDate, type Look } from './parts';

const DAY = 86_400_000;
const TYPES = 'course assign quiz resource folder page url forum zoom questionnaire'.split(' ');
export const typeKey = (module = '') => {
  const type = module === 'feedback' ? 'questionnaire' : module;
  return `type_${TYPES.includes(type) ? type : 'other'}`;
};

/** The list of items in the courses, shared by the search and the files. */
export function useSearchList(baseUrl: string) {
  const [list, setList] = useState<SearchList>();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    void readSearchList(baseUrl).then((saved) => setList((current) => current ?? saved));
  }, [baseUrl]);

  /** Unless `force`, only when the saved list is more than a day old. */
  const load = useCallback(
    async (force: boolean) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const saved = await readSearchList(baseUrl);
        if (force || !saved || Date.now() - saved.at > DAY) {
          setLoading(true);
          setError(undefined);
          try {
            const result: SearchResult = await browser.runtime.sendMessage('index');
            if (result.ok) setList(result.list);
            else setError(result.error);
          } catch {
            setError('UNEXPECTED_SHAPE');
          }
          setLoading(false);
        }
      } finally {
        busy.current = false;
      }
    },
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
}

export function Search({ look, files, courses, extra }: Props) {
  const { list, error, loading, load } = files;
  const { baseUrl } = look;
  // The query is only ever here: it is never saved.
  const [query, setQuery] = useState('');
  const results = useRef<HTMLUListElement>(null);

  const found = search(query, baseUrl, courses);
  const failed = courses.filter((c) => c.failed);
  // Nothing could be loaded: that is not the same as finding nothing.
  const nothing = !list || (list.at === 0 && failed.length > 0);
  const count = found ? found.screens.length + found.items.length : 0;
  let status = '';
  if (loading && (!list || (found && !count))) status = t('searchLoading');
  else if (found && count) {
    status = found.capped ? t('searchCapped') : `${t('searchCount')} ${count}`;
  } else if (found && !nothing) status = t('searchNone');

  return (
    <form
      role="search"
      class="search"
      onSubmit={(e) => {
        e.preventDefault();
        // Never opens it: opening can mark it as done in Moodle.
        results.current?.querySelector('a')?.focus();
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
        <ul class="results box" ref={results}>
          {found.screens.map((screen) => (
            <li key={screen.name}>
              <a href={YEDION_LOGIN} target="_blank" rel="noreferrer" dir="auto">
                {screen.name}
              </a>
              <div class="muted">
                {t('searchPath')}{' '}
                <bdi dir="rtl" lang="he">
                  {screen.path}
                </bdi>
              </div>
            </li>
          ))}
          {found.items.map((hit) => (
            <li key={hit.key}>
              <a href={hit.url} title={hit.title} target="_blank" rel="noreferrer" dir="auto">
                {hit.name}
              </a>
              <div class="muted">
                {t(typeKey(hit.module))}
                {hit.course && (
                  <>
                    {' · '}
                    <bdi title={hit.course.fullName}>{hit.course.name}</bdi>
                    {hit.section && (
                      <>
                        {' · '}
                        <bdi>{hit.section}</bdi>
                      </>
                    )}
                    {hit.url === courseUrl(baseUrl, hit.course.id) &&
                      ` · ${t('searchOpensCourse')}`}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {(error || list || extra) && (
        <p class="muted search-foot">
          {!!list?.at && (
            <>
              {t('searchListFrom')} <bdi>{fullDate(list.at)}</bdi>
            </>
          )}
          <button type="button" disabled={loading} onClick={() => void load(true)}>
            {t(loading ? 'loading' : 'searchUpdate')}
          </button>
          {extra}
        </p>
      )}
    </form>
  );
}
