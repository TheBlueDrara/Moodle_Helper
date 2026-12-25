/** How to get class files into NotebookLM, in four pictures (docs/DOWNLOADS.md). */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { t } from '../../lib/page';
import { NOTEBOOK_URL } from '../dashboard/Notebook';

/** The pictures are in public/help/. Steps 3 and 4 are drawings until there are real ones. */
function Picture({ file, alt }: { file: string; alt: string }) {
  return <img class="demo" src={`/help/${file}`} width={612} height={540} alt={t(alt)} />;
}

function Step(props: { n: number; title: ComponentChildren; children: ComponentChildren }) {
  return (
    <li class="card">
      <h2>
        <span aria-hidden="true">{props.n}. </span>
        {props.title}
      </h2>
      {props.children}
    </li>
  );
}

export function Help() {
  // A still picture until the press: a GIF alone can't be stopped.
  const [playing, setPlaying] = useState(false);
  return (
    <main class="help">
      <h1>{t('helpTitle')}</h1>
      <p>{t('helpStart')}</p>
      <ol class="steps">
        <Step n={1} title={t('helpStep1')}>
          <p class="muted">{t('helpStep1Note')}</p>
          <Picture file="step1.png" alt="helpAlt1" />
        </Step>
        <Step n={2} title={t('helpStep2')}>
          <Picture file="step2.png" alt="helpAlt2" />
        </Step>
        <Step
          n={3}
          title={
            <>
              {t('helpStep3')}
              <a href={NOTEBOOK_URL} target="_blank" rel="noreferrer">
                NotebookLM
              </a>{' '}
              {t('helpStep3b')}
            </>
          }
        >
          <Picture file="step3.png" alt="helpAlt3" />
        </Step>
        <Step n={4} title={t('helpStep4')}>
          <Picture file={playing ? 'step4.gif' : 'step4.png'} alt="helpAlt4" />
          <p>
            <button type="button" onClick={() => setPlaying(!playing)}>
              {t(playing ? 'helpPause' : 'helpPlay')}
            </button>
          </p>
          <p class="muted">{t('helpNoDrag')}</p>
        </Step>
      </ol>
      <section class="card">
        <h2>{t('helpBefore')}</h2>
        <ul>
          {[1, 2, 3].map((n) => (
            <li key={n}>{t(`helpBefore${n}`)}</li>
          ))}
        </ul>
      </section>
      <p>{t('helpRecordings')}</p>
    </main>
  );
}
