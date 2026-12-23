import { useEffect, useState } from 'preact/hooks';
import { t } from '../../lib/page';
import {
  YEDION_LOGIN,
  YEDION_ORIGIN,
  type FileKind,
  type Test,
  type TestsData,
} from '../../lib/yedion/yedion';
import { disconnectYedion } from '../../lib/yedion/yedionAccess';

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

function useYedion() {
  const [state, setState] = useState<{ access: boolean; data?: TestsData }>();
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const access = await browser.permissions.contains({ origins: [YEDION_ORIGIN] });
      const { tests } = await browser.storage.local.get('tests');
      if (active) setState({ access, data: tests as TestsData | undefined });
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
  }, []);
  return state;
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

function YedionLink({ button }: { button?: boolean }) {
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

function TestsTable({ tests }: { tests: Test[] }) {
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);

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
            {tests.map((test) => (
              <tr key={test.key}>
                <td>
                  <bdi>{test.course}</bdi>
                </td>
                <td data-label={t('columnTest')}>
                  <bdi>{test.name}</bdi>
                  {test.sitting && (
                    <>
                      {' · '}
                      <bdi>{test.sitting}</bdi>
                    </>
                  )}
                </td>
                <td
                  class={/^\d+([.,]\d+)?$/.test(test.grade) ? 'score' : undefined}
                  data-label={t('columnGradeStatus')}
                >
                  <bdi>{test.grade || '—'}</bdi>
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
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Tests() {
  const state = useYedion();
  if (!state) return null;
  const { access, data } = state;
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
                <TestsTable tests={data.tests} />
              ) : (
                !data.unreadable && <p>{t('noTests')}</p>
              )}
            </>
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
