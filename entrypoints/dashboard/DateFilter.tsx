/** The date line of a tab (docs/DATE-FILTER.md): one filter per tab, forgotten on reload. */
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { t } from '../../lib/page';
import { dateEnds, type DateRange, type Direction, type Why } from '../../lib/tabs';
import { mediumDate } from './parts';

export const ALL_DATES: DateRange = { choice: 'all', from: '', to: '' };

const CHOICES = ['all', '3', '7', '14', 'month', 'dates'] as const;

const WORDS: Record<Direction, string[]> = {
  back: ['datesAll', 'dates3', 'dates7', 'dates14', 'datesMonth'],
  ahead: ['aheadAll', 'ahead3', 'ahead7', 'ahead14', 'aheadMonth'],
  both: ['aroundAll', 'around3', 'around7', 'around14', 'aroundMonth'],
};

const DATE_FIELDS = [
  ['from', 'dateFrom'],
  ['to', 'dateTo'],
] as const;

/**
 * Whether an item was new at any time since the page loaded: it keeps its place, so that nothing
 * moves after "seen".
 */
export function useHeld(all: { key: string; isNew: boolean }[]) {
  const held = useRef(new Set<string>()).current;
  for (const entry of all) if (entry.isNew) held.add(entry.key);
  return (entry: { key: string }) => held.has(entry.key);
}

export function DateLine(props: {
  label: string;
  direction: Direction;
  /** Its own words for "everything". */
  all?: string;
  /** "More than a month" is not offered. */
  noMonth?: boolean;
  range: DateRange;
  onChange: (range: DateRange) => void;
  result: { hidden: unknown[]; why: Why[] };
  /** Quiet words at the end of the line. */
  children?: ComponentChildren;
}) {
  const { label, direction, all, noMonth, range, onChange, result, children } = props;
  const { hidden, why } = result;
  const select = useRef<HTMLSelectElement>(null);
  const ends = range.choice === 'dates' ? dateEnds(range) : [];
  const count = (
    <>
      {t('datesHidden')} <bdi>{hidden.length}</bdi>.
    </>
  );
  const clear = (
    <button
      type="button"
      class={why.length ? undefined : 'quiet'}
      onClick={() => {
        onChange(ALL_DATES);
        select.current!.focus();
      }}
    >
      {t('datesClear')}
    </button>
  );
  return (
    <>
      <div class="dates">
        <label class="filter">
          {t(label)}
          <select
            ref={select}
            value={range.choice}
            onChange={(e) =>
              onChange({ ...range, choice: e.currentTarget.value as DateRange['choice'] })
            }
          >
            {CHOICES.map(
              (value, i) =>
                !(noMonth && value === 'month') && (
                  <option key={value} value={value}>
                    {t(
                      value === 'dates'
                        ? 'datesPick'
                        : (value === 'all' && all) || WORDS[direction][i]!,
                    )}
                  </option>
                ),
            )}
          </select>
        </label>
        {range.choice === 'dates' &&
          DATE_FIELDS.map(([end, key]) => (
            <label key={end} class="filter">
              {t(key)}
              <input
                type="date"
                value={range[end]}
                onInput={(e) => onChange({ ...range, [end]: e.currentTarget.value })}
              />
            </label>
          ))}
        {hidden.length > 0 && !why.length && (
          <span class="muted">
            {count} {clear}
          </span>
        )}
        {children}
      </div>
      {/* The browser shows the fields in its own language. */}
      {ends.some((at) => at !== undefined) && (
        <p class="muted range">
          {DATE_FIELDS.map(([, key], i) =>
            ends[i] === undefined ? null : (
              <span key={key}>
                {t(key)} <bdi>{mediumDate(ends[i])}</bdi>{' '}
              </span>
            ),
          )}
        </p>
      )}
      {why.length > 0 && (
        <div class="notice dates-notice">
          <p>
            {count} {t('datesImportant')} {why.map((key) => t(key)).join(', ')}.
          </p>
          {clear}
        </div>
      )}
    </>
  );
}

/** Says the result of a choice to a screen reader. */
export const DateStatus = ({ filtering, count }: { filtering: boolean; count: number }) => (
  <p class="sr dates-status" role="status">
    {filtering && `${t('searchCount')} ${count}`}
  </p>
);
