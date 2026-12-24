/** Working out a multiple-choice score from the college's Excel sheet. Nothing leaves the page. */
import type { Ref } from 'preact';
import { useState } from 'preact/hooks';
import { t } from '../../lib/page';
import { readScore, type Score } from '../../lib/yedion/score';

const ERRORS = {
  notFound: ['scoreNotInFile', 'number'],
  duplicate: ['scoreDuplicate', 'number'],
  wrongCourse: ['scoreWrongCourse', 'file'],
  unreadable: ['scoreUnreadable', 'file'],
  noNumber: ['scoreNoNumber', 'number'],
  noFile: ['scoreNoFile', 'file'],
} as const;

export function ScoreResult(props: {
  score: Score;
  labelRef: Ref<HTMLSpanElement>;
  onRemove: () => void;
  removeLabel: string;
}) {
  const { correct, total } = props.score;
  return (
    <div class="result">
      <span class="pill plain" tabIndex={-1} ref={props.labelRef}>
        {t('scoreCalculated')} <bdi>{Math.round((correct / total) * 1000) / 10}</bdi>
      </span>
      <span class="muted">
        {t('scoreCorrect')}{' '}
        <bdi dir="ltr">
          {correct} / {total}
        </bdi>{' '}
        · {t('scoreUnofficial')}
      </span>
      <button type="button" aria-label={props.removeLabel} onClick={props.onRemove}>
        {t('scoreRemove')}
      </button>
    </div>
  );
}

/** Under a test's row. */
export function ScoreForm(props: {
  course: string;
  onScore: (score: Score) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState<keyof typeof ERRORS>();
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState<string>();
  const [message, field] = error ? ERRORS[error] : [];
  const invalid = (name: 'number' | 'file') =>
    field === name ? { 'aria-invalid': true, 'aria-describedby': 'score-error' } : {};

  async function submit(form: HTMLFormElement) {
    const [number, file] = form.querySelectorAll('input');
    const fail = (error: keyof typeof ERRORS) => {
      setError(error);
      (ERRORS[error][1] === 'number' ? number! : file!).focus();
    };
    // Our own words: Chrome's would follow Chrome's language.
    if (!/^\d{1,4}$/.test(number!.value)) return fail('noNumber');
    if (!file!.files?.length) return fail('noFile');
    setReading(true);
    setError(undefined);
    const result = await readScore(file!.files![0]!, number!.value, props.course);
    // Cancelled while reading.
    if (!form.isConnected) return;
    setReading(false);
    if (result.ok) return props.onScore(result.score);
    fail(result.error);
  }

  return (
    <form
      class="panelbox score-form"
      noValidate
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
          onInput={() => setError(undefined)}
          {...invalid('number')}
        />
      </label>
      {/* Chrome's own file button follows Chrome's language: ours shows instead. */}
      <label class="pick">
        <span>{t('scoreStep2')}</span>
        <input
          type="file"
          class="sr"
          accept=".xlsx"
          required
          onChange={(e) => {
            setFileName(e.currentTarget.files?.[0]?.name);
            setError(undefined);
          }}
          {...invalid('file')}
        />
        <span class="button" aria-hidden="true">
          {t('fileChoose')}
        </span>{' '}
        <bdi>{fileName ?? t('fileNone')}</bdi>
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
      </button>{' '}
      <button type="button" onClick={props.onCancel}>
        {t('cancel')}
      </button>
    </form>
  );
}

// One function for every render, so Preact calls it only when the input appears.
const focusOnMount = (input: HTMLInputElement | null) => input?.focus();
