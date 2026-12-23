/** Working out a multiple-choice score from the college's Excel sheet. Nothing leaves the page. */
import type { Ref } from 'preact';
import { useState } from 'preact/hooks';
import { t } from '../../lib/page';
import { readScore, type Score, type ScoreError } from '../../lib/yedion/score';

const ERRORS = {
  notFound: ['scoreNotInFile', 'number'],
  duplicate: ['scoreDuplicate', 'number'],
  wrongCourse: ['scoreWrongCourse', 'file'],
  unreadable: ['scoreUnreadable', 'file'],
} as const;

export function ScoreResult(props: {
  score: Score;
  labelRef: Ref<HTMLSpanElement>;
  onRemove: () => void;
}) {
  const { correct, total } = props.score;
  return (
    <>
      <span class="label neutral" tabIndex={-1} ref={props.labelRef}>
        {t('scoreCalculated')} <bdi>{Math.round((correct / total) * 1000) / 10}</bdi>
      </span>
      <span class="muted">
        {t('scoreCorrect')}{' '}
        <bdi dir="ltr">
          {correct} / {total}
        </bdi>{' '}
        · {t('scoreUnofficial')}
      </span>
      <button type="button" onClick={props.onRemove}>
        {t('scoreRemove')}
      </button>
    </>
  );
}

/** The table row under a test. */
export function ScoreForm(props: {
  course: string;
  onScore: (score: Score) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<ScoreError>();
  const [reading, setReading] = useState(false);
  const [message, field] = error ? ERRORS[error] : [];
  const invalid = (name: 'number' | 'file') =>
    field === name ? { 'aria-invalid': true, 'aria-describedby': 'score-error' } : {};

  async function submit(form: HTMLFormElement) {
    const [number, file] = form.querySelectorAll('input');
    setReading(true);
    setError(undefined);
    const result = await readScore(file!.files![0]!, number!.value, props.course);
    // Cancelled while reading.
    if (!form.isConnected) return;
    setReading(false);
    if (result.ok) return props.onScore(result.score);
    setError(result.error);
    (ERRORS[result.error][1] === 'number' ? number! : file!).focus();
  }

  return (
    <tr class="score-form">
      <td colSpan={5}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
          onKeyDown={(e) => e.key === 'Escape' && props.onCancel()}
        >
          <p>{t('scoreIntro')}</p>
          <label>
            {t('scoreStep1')}
            <input
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9]{1,4}"
              maxLength={4}
              autocomplete="off"
              required
              ref={focusOnMount}
              {...invalid('number')}
            />
          </label>
          <label>
            {t('scoreStep2')}
            <input type="file" accept=".xlsx" required {...invalid('file')} />
          </label>
          <p class="muted">{t('scorePrivacy')}</p>
          <div role="alert">
            {message && (
              <p class="notice" id="score-error">
                {t(message)}
              </p>
            )}
          </div>
          <button type="submit" class="primary" disabled={reading}>
            {t(reading ? 'loading' : 'scoreSubmit')}
          </button>
          <button type="button" onClick={props.onCancel}>
            {t('cancel')}
          </button>
        </form>
      </td>
    </tr>
  );
}

// One function for every render, so Preact calls it only when the input appears.
const focusOnMount = (input: HTMLInputElement | null) => input?.focus();
