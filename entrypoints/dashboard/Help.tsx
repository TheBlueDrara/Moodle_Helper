/** The help tab: the guides as blocks, or one guide in pictures (docs/HELP-TAB.md). */
import { Icon } from '../../components/Icon';
import { useEffect, useRef, useState } from 'preact/hooks';
import { GUIDES, guideKey, type Guide, type Step } from '../../lib/guides';
import { t } from '../../lib/page';
import { NOTEBOOK_URL } from './Notebook';

const TAB_NAMES: Record<NonNullable<Guide['start']>, string> = {
  tasks: 'tabTasks',
  tests: 'tabTests',
  files: 'tabFiles',
  recordings: 'tabRecordings',
  week: 'tabWeek',
  'posts/help': 'askEntry',
};

function GuideStep({ guide, step, n }: { guide: Guide; step: Step; n: number }) {
  // A still picture until the press: a GIF alone can't be stopped.
  const [playing, setPlaying] = useState(false);
  const key = `${guideKey(guide.slug)}_${n}`;
  const note = step.note && <p class="muted">{t(`${key}n`)}</p>;
  return (
    <li class="card">
      <h3>
        <span aria-hidden="true">{n}. </span>
        {t(key)}
        {step.link && (
          <>
            <a href={NOTEBOOK_URL} target="_blank" rel="noreferrer">
              NotebookLM
            </a>{' '}
            {t(`${key}b`)}
          </>
        )}
      </h3>
      {!step.demo && note}
      <img
        class="demo"
        src={`/help/${guide.slug}-${n}.${playing ? 'gif' : 'png'}`}
        width={612}
        height={540}
        loading="lazy"
        alt={t(`${key}a`)}
      />
      {step.demo && (
        <>
          <p>
            <button type="button" onClick={() => setPlaying(!playing)}>
              {t(playing ? 'helpPause' : 'helpPlay')}
            </button>
          </p>
          {note}
        </>
      )}
    </li>
  );
}

const Back = () => (
  <p class="back">
    <a href="#help">
      <Icon name="arrow-right" />
      {t('helpBack')}
    </a>
  </p>
);

export function Help({ guide, shown }: { guide?: Guide; shown: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  const open = useRef<string>(undefined);
  const slug = guide?.slug;
  // Not a layout effect: the focus on a panel that was just opened comes first.
  useEffect(() => {
    const before = open.current;
    open.current = shown ? slug : undefined;
    if (!shown || before === slug) return;
    if (slug) {
      scrollTo(0, 0);
      title.current!.focus({ preventScroll: true });
    } else if (before) {
      document.querySelector<HTMLElement>(`#panel-help [href="#help/${before}"]`)!.focus();
    }
  }, [shown, slug]);

  if (!guide) {
    return (
      <div class="guides">
        <h2 class="sr">{t('tabHelp')}</h2>
        {[...new Set(GUIDES.map((g) => g.group))].map((group) => (
          <section key={group}>
            <h3>{t(group)}</h3>
            <ul class="cards">
              {GUIDES.filter((g) => g.group === group).map((g) => (
                <li key={g.slug}>
                  <a class={`guide ${g.tone}`} href={`#help/${g.slug}`}>
                    <strong>{t(`${guideKey(g.slug)}_t`)}</strong>
                    <span class="muted">{t(`${guideKey(g.slug)}_d`)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }
  const key = guideKey(guide.slug);
  return (
    <article key={guide.slug}>
      <Back />
      <h2 tabIndex={-1} ref={title}>
        {t(`${key}_t`)}
      </h2>
      {guide.intro && <p>{t(`${key}_i`)}</p>}
      {guide.start && (
        <p>
          {t('helpStartsAt')} <a href={`#${guide.start}`}>{t(TAB_NAMES[guide.start])}</a>
        </p>
      )}
      <ol class="steps">
        {guide.steps.map((step, i) => (
          <GuideStep key={i} guide={guide} step={step} n={i + 1} />
        ))}
      </ol>
      <Back />
    </article>
  );
}
