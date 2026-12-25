/** Where a test from Moodle was read, inside a link that opens it in a new tab. */
import { t } from '../lib/page';

export function ToldSource({ test }: { test: { source: 'post' | 'task' } }) {
  return (
    <span class="told-source">
      {t(test.source === 'post' ? 'toldPost' : 'toldTask')}
      <span aria-hidden="true">{'\u00a0↗'}</span>
      <span class="sr">, {t('opensNewTab')}</span>
    </span>
  );
}
