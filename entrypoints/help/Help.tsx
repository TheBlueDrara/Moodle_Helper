/** How to get class files into NotebookLM (docs/NOTEBOOK.md). */
import { useState } from 'preact/hooks';
import { t } from '../../lib/page';
import { NOTEBOOK_URL } from '../dashboard/Notebook';

const Items = ({ k }: { k: string }) => (
  <>
    {[1, 2, 3, 4].map((n) => (
      <li key={n}>{t(`${k}${n}`)}</li>
    ))}
  </>
);

/** A still picture until the press: a GIF alone can't be stopped. */
function Demo() {
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <img
        class="demo"
        src={playing ? '/help/notebook.gif' : '/help/notebook.png'}
        width={480}
        height={400}
        alt={t('helpDemoAlt')}
      />
      <p>
        <button type="button" onClick={() => setPlaying(!playing)}>
          {t(playing ? 'helpPause' : 'helpPlay')}
        </button>
      </p>
      <p class="muted">{t('helpDrawing')}</p>
    </>
  );
}

export function Help() {
  return (
    <main>
      <h1>{t('helpTitle')}</h1>
      <section class="card">
        <h2>{t('helpWhy')}</h2>
        <p>{t('helpWhyText')}</p>
        <p>{t('helpAsk')}</p>
        <ul>
          <Items k="helpAsk" />
        </ul>
      </section>
      <section class="card">
        <h2>{t('helpGet')}</h2>
        <ol>
          <Items k="helpGet" />
        </ol>
        <p class="muted">{t('helpAskEach')}</p>
      </section>
      <section class="card">
        <h2>{t('helpAdd')}</h2>
        <ol>
          <li>
            {t('helpAdd1')}{' '}
            <a href={NOTEBOOK_URL} target="_blank" rel="noreferrer">
              NotebookLM
            </a>{' '}
            {t('helpAdd1b')}
          </li>
          <li>{t('helpAdd2')}</li>
          <li>{t('helpAdd3')}</li>
          <li>{t('helpAdd4')}</li>
        </ol>
        <Demo />
        <h3>{t('helpNoDrag')}</h3>
        <p>{t('helpNoDragText')}</p>
      </section>
      <section class="card">
        <h2>{t('helpKinds')}</h2>
        <ul>
          <Items k="helpKinds" />
        </ul>
      </section>
      <section class="card">
        <h2>{t('helpRecordings')}</h2>
        <p>{t('helpRecordingsText')}</p>
      </section>
      <section class="card">
        <h2>{t('helpKnow')}</h2>
        <ul>
          <Items k="helpKnow" />
        </ul>
      </section>
    </main>
  );
}
