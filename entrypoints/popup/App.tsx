import { t } from '../../lib/page';
import { useSetup } from '../../lib/useSetup';
import { Report } from './Report';

export function App() {
  const setup = useSetup();
  return (
    <main>
      <h1>{t('extName')}</h1>
      {setup.state === 'ready' && <Report key={setup.baseUrl} baseUrl={setup.baseUrl} />}
      {(setup.state === 'unset' || setup.state === 'noAccess') && (
        <>
          <p>{t(setup.state === 'unset' ? 'setupNeeded' : 'accessMissing')}</p>
          <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
            {t('openSettings')}
          </button>
        </>
      )}
    </main>
  );
}
