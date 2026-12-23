/** "What do I need in the exam?" Nothing is stored or sent. */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { neededGrade, type Needed as Answer } from '../../lib/needed';
import { t } from '../../lib/page';

function Result({ answer }: { answer: Exclude<Answer, { kind: 'weights' }> }) {
  return (
    <>
      {answer.kind === 'impossible' ? (
        <>
          <p class="answer">{t('calcImpossible')}</p>
          <p>
            {t('calcHighest')} <bdi>{answer.highest}</bdi>
          </p>
        </>
      ) : answer.kind === 'reached' ? (
        <p class="answer">{t('calcReached')}</p>
      ) : (
        <>
          <p class="answer">
            {t('calcNeeded')} <bdi>{answer.grade}</bdi>
          </p>
          {answer.kind === 'minimum' && <p class="muted">{t('calcByMinimum')}</p>}
        </>
      )}
      <p class="muted">
        {t('calcExamWeight')} <bdi dir="ltr">{answer.examWeight}%</bdi> · {t('calcUnofficial')}
      </p>
    </>
  );
}

export function Needed() {
  // Only the parts' ids: the values stay in the inputs.
  const [parts, setParts] = useState([0]);
  const [answer, setAnswer] = useState<Answer>();
  const form = useRef<HTMLFormElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const added = useRef(false);
  const nextId = useRef(1);
  const wrong = answer?.kind === 'weights';
  const lastPart = () => form.current!.querySelector('fieldset:last-of-type')!;

  useLayoutEffect(() => {
    if (!added.current) return;
    added.current = false;
    lastPart().querySelector('input')!.focus();
  }, [parts]);
  // After the render, so the field already carries the error when it is read out.
  useLayoutEffect(() => {
    if (answer?.kind === 'weights') lastPart().querySelectorAll('input')[1]!.focus();
  }, [answer]);

  function change(next: number[]) {
    setParts(next);
    setAnswer(undefined);
  }

  function submit() {
    const value = (input: Element) => (input as HTMLInputElement).valueAsNumber;
    const [target, minimum] = [...form.current!.querySelectorAll('.fields input')].map(value);
    setAnswer(
      neededGrade(
        [...form.current!.querySelectorAll('fieldset')].map((set) => {
          const [grade, weight] = [...set.querySelectorAll('input')].map(value);
          return { grade: grade!, weight: weight! };
        }),
        target!,
        minimum || 0,
      ),
    );
  }

  const grade = { type: 'number', min: 0, max: 100, step: 'any', dir: 'ltr' } as const;
  return (
    <section class="needed card">
      <details>
        <summary>
          <h2>{t('calcTitle')}</h2>
        </summary>
        <form
          ref={form}
          onInput={() => setAnswer(undefined)}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <p class="muted" id="calc-hint">
            {t('calcHint')}
          </p>
          {parts.map((id, i) => {
            const invalid = wrong && i === parts.length - 1;
            return (
              <fieldset key={id}>
                <legend>
                  {t('calcPart')} <bdi>{i + 1}</bdi>
                </legend>
                <label>
                  {t('calcGrade')}
                  <input {...grade} required />
                </label>
                <label>
                  {t('calcWeight')}
                  <input
                    {...grade}
                    min={1}
                    max={99}
                    required
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? 'calc-error' : 'calc-hint'}
                  />
                </label>
                {parts.length > 1 && (
                  <button
                    type="button"
                    aria-label={`${t('calcRemove')}: ${t('calcPart')} ${i + 1}`}
                    onClick={() => {
                      change(parts.filter((part) => part !== id));
                      add.current!.focus();
                    }}
                  >
                    {t('calcRemove')}
                  </button>
                )}
              </fieldset>
            );
          })}
          <button
            type="button"
            ref={add}
            onClick={() => {
              added.current = true;
              change([...parts, nextId.current++]);
            }}
          >
            {t('calcAdd')}
          </button>
          <div class="fields">
            <label>
              {t('calcTarget')}
              <input {...grade} required />
            </label>
            <label>
              {t('calcMinimum')}
              <input {...grade} />
            </label>
          </div>
          <button type="submit" class="primary">
            {t('scoreSubmit')}
          </button>
          <div role="alert">
            {wrong && (
              <p class="notice" id="calc-error">
                {t('calcWeightsError')}
              </p>
            )}
          </div>
          <div role="status">
            {answer && answer.kind !== 'weights' && <Result answer={answer} />}
          </div>
        </form>
      </details>
    </section>
  );
}
