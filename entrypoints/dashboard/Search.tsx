import { useEffect, useRef, useState } from 'preact/hooks';
import { ErrorNotice } from '../../components/Page';
import { withShortNames } from '../../lib/courseName';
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
import { NotChecked } from './GradePosts';

const DAY = 86_400_000;
const TYPES = 'course assign quiz resource folder page url forum zoom questionnaire'.split(' ');
const typeKey = (module = '') => {
  const type = module === 'feedback' ? 'questionnaire' : module;
  return `type_${TYPES.includes(type) ? type : 'other'}`;
};

export function Search({ baseUrl, known }: { baseUrl: string; known: string[] }) {
  // The query is only ever here: it is never saved.
  const [query, setQuery] = useState('');
  const [list, setList] = useState<SearchList>();
  const [error, setError] = useState<MoodleErrorCode>();
  const [loading, setLoading] = useState(false);
  const results = useRef<HTMLUListElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    void readSearchList(baseUrl).then((saved) => setList((current) => current ?? saved));
  }, [baseUrl]);

  async function load(force: boolean) {
    if (busy.current) return;
    busy.current = true;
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
    busy.current = false;
  }

  const courses = list ? withShortNames(list.courses, known) : [];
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
      class="card search"
      onSubmit={(e) => {
        e.preventDefault();
        // Never opens it: opening can mark it as done in Moodle.
        results.current?.querySelector('a')?.focus();
      }}
    >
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
      <p role="status" class="muted">
        {status}
      </p>
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!nothing} />}
      {found && failed.length > 0 && (
        <NotChecked
          baseUrl={baseUrl}
          courses={failed}
          all={nothing}
          text={nothing ? 'searchAllFailed' : 'searchNotChecked'}
          saved={false}
        />
      )}
      {found && count > 0 && (
        <ul class="results" ref={results}>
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
      {(error || (found && list)) && (
        <p class="muted search-foot">
          {!!list?.at && (
            <>
              {t('searchListFrom')}{' '}
              <bdi>
                {new Intl.DateTimeFormat(t('locale'), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(list.at)}
              </bdi>
            </>
          )}
          <button type="button" disabled={loading} onClick={() => void load(true)}>
            {t(loading ? 'loading' : 'searchUpdate')}
          </button>
        </p>
      )}
    </form>
  );
}
