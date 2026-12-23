import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../lib/page';
import {
  YEDION_LOGIN,
  YEDION_ORIGIN,
  type FileKind,
  type Test,
  type TestsData,
} from '../../lib/yedion/yedion';
import { disconnectYedion } from '../../lib/yedion/yedionAccess';
import { readScores, saveScore, type Score } from '../../lib/yedion/score';
import { ScoreForm, ScoreResult } from './Score';

const COLUMNS = [
  'columnCourse',
  'columnTest',
  'columnGradeStatus',
  'columnAppealBy',
  'columnFiles',
];
const FILES = [
  ['notebook', 'fileNotebook'],
  ['solution', 'fileSolution'],
] as const;

/** The connection to מידע-נט and what was saved from it. `read` must be a stable function. */
export function useYedion<T>(read: () => Promise<T>) {
  const [state, setState] = useState<T & { access: boolean }>();
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const access = await browser.permissions.contains({ origins: [YEDION_ORIGIN] });
      const saved = await read();
      if (active) setState({ ...saved, access });
    };
    const changed = () => void refresh();
    changed();
    browser.storage.onChanged.addListener(changed);
    browser.permissions.onAdded.addListener(changed);
    browser.permissions.onRemoved.addListener(changed);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(changed);
      browser.permissions.onAdded.removeListener(changed);
      browser.permissions.onRemoved.removeListener(changed);
    };
  }, [read]);
  return state;
}

async function readSaved() {
  const { tests } = await browser.storage.local.get('tests');
  return { data: tests as TestsData | undefined, scores: await readScores() };
}

/**
 * Presses the site's button in the first open tab that shows the test. False if none does.
 * Sent from this page, not the worker, so the user's click carries over to the tab.
 */
async function pressInTab(key: string, press: FileKind): Promise<boolean> {
  for (const tab of await browser.tabs.query({ url: YEDION_ORIGIN })) {
    const answer: unknown = await browser.tabs
      .sendMessage(tab.id!, { press, key })
      .catch(() => undefined);
    if (!answer || typeof answer !== 'object') continue;
    if ((answer as { focus: boolean }).focus) {
      await browser.tabs.update(tab.id!, { active: true });
      await browser.windows.update(tab.windowId, { focused: true });
    }
    return true;
  }
  return false;
}

export function YedionLink({ button }: { button?: boolean }) {
  return (
    <a
      class={button ? 'button primary' : undefined}
      href={YEDION_LOGIN}
      target="_blank"
      rel="noreferrer"
    >
      {t('testsOpenYedion')}
    </a>
  );
}

const isOfficial = (grade: string) => /^\d+([.,]\d+)?$/.test(grade);

/** Rows with something to open or a grade go first. Otherwise the site's order. */
const usefulFirst = (tests: Test[]) => {
  const useful = (t: Test) => Number(t.notebook || t.solution || isOfficial(t.grade));
  return [...tests].sort((a, b) => useful(b) - useful(a));
};

function TestsTable({ tests, scores }: { tests: Test[]; scores: Record<string, Score> }) {
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);

  // One score form at a time, by the test's key.
  const [open, setOpen] = useState<string>();
  // The element to focus once it is on screen: `button:<key>` or `result:<key>`.
  const focusNext = useRef<string | undefined>(undefined);
  const focus = (id: string) => (element: HTMLElement | null) => {
    if (!element || focusNext.current !== id) return;
    focusNext.current = undefined;
    element.focus();
  };

  async function press(key: string, kind: FileKind) {
    setBusy(true);
    setNotFound(false);
    try {
      setNotFound(!(await pressInTab(key, kind)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div role="status">
        {notFound && (
          <p class="notice">
            {t('testsNotFound')} <YedionLink />
          </p>
        )}
      </div>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              {COLUMNS.map((key) => (
                <th key={key} scope="col">
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {usefulFirst(tests).map((test) => {
              const official = isOfficial(test.grade);
              const canCalculate = test.solution && !official;
              const score = canCalculate ? scores[test.key] : undefined;
              const expanded = canCalculate && !score && open === test.key;
              return (
                <Fragment key={test.key}>
                  <tr>
                    <td>
                      <bdi>{test.course}</bdi>
                    </td>
                    <td data-label={t('columnTest')}>
                      <bdi>{test.name}</bdi>
                      {test.sitting && (
                        <>
                          {' · '}
                          {t('nextSitting')} <bdi>{test.sitting}</bdi>
                        </>
                      )}
                    </td>
                    <td class={official ? 'score' : undefined} data-label={t('columnGradeStatus')}>
                      <bdi>{test.grade || '—'}</bdi>
                      {canCalculate && (
                        <div class="calc">
                          {score ? (
                            <ScoreResult
                              score={score}
                              labelRef={focus(`result:${test.key}`)}
                              onRemove={() => {
                                focusNext.current = `button:${test.key}`;
                                void saveScore(test.key, undefined);
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              ref={focus(`button:${test.key}`)}
                              aria-expanded={expanded}
                              onClick={() => setOpen(expanded ? undefined : test.key)}
                            >
                              {t('scoreOpen')}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td class="num" data-label={t('columnAppealBy')}>
                      <bdi>{test.appealBy || '—'}</bdi>
                    </td>
                    <td class="files" data-label={t('columnFiles')}>
                      <div>
                        {FILES.map(
                          ([kind, label]) =>
                            test[kind] && (
                              <button
                                key={kind}
                                type="button"
                                disabled={busy}
                                // The second click of a double click must not press again.
                                onClick={(e) => e.detail > 1 || void press(test.key, kind)}
                              >
                                {t(label)}
                              </button>
                            ),
                        )}
                        {!test.notebook && !test.solution && '—'}
                      </div>
                    </td>
                  </tr>
                  {expanded && (
                    <ScoreForm
                      course={test.course}
                      onCancel={() => {
                        focusNext.current = `button:${test.key}`;
                        setOpen(undefined);
                      }}
                      onScore={async (score) => {
                        focusNext.current = `result:${test.key}`;
                        await saveScore(test.key, score);
                        setOpen(undefined);
                      }}
                    />
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Tests() {
  const state = useYedion(readSaved);
  if (!state) return null;
  const { access, data, scores } = state;
  return (
    <section class="tests card">
      <h2>{t('tests')}</h2>
      {!access ? (
        <>
          <p>{t('testsConnectHint')}</p>
          <button
            type="button"
            class="primary"
            // Nothing may be awaited before this call, or the click no longer counts.
            onClick={() => void browser.permissions.request({ origins: [YEDION_ORIGIN] })}
          >
            {t('testsConnect')}
          </button>
        </>
      ) : (
        <>
          {!data ? (
            <>
              <p>{t('testsOpenHint')}</p>
              <YedionLink button />
            </>
          ) : (
            <>
              {data.unreadable && (
                <p role="alert" class="notice">
                  {t('testsUnreadable')} <YedionLink />
                </p>
              )}
              {data.tests.length > 0 ? (
                <TestsTable tests={data.tests} scores={scores} />
              ) : (
                !data.unreadable && <p>{t('noTests')}</p>
              )}
            </>
          )}
          {data && (
            <p class="muted">
              {t('averageHint')} <YedionLink />
            </p>
          )}
          <p class="tests-footer">
            {data && (data.tests.length > 0 || !data.unreadable) && (
              <span>
                {t('testsReadAt')}{' '}
                <bdi>
                  {new Intl.DateTimeFormat(t('locale'), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(data.readAt)}
                </bdi>
              </span>
            )}
            <button type="button" class="danger" onClick={() => void disconnectYedion()}>
              {t('testsDisconnect')}
            </button>
          </p>
        </>
      )}
    </section>
  );
}
