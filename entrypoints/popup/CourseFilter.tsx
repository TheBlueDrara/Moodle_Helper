/** "Only this course" for a long list. Never saved: every opening starts with all of them. */
import { useRef, useState } from 'preact/hooks';
import { dueSoon, type Item } from '../../lib/moodle/items';
import { t } from '../../lib/page';

/** `open`: the tasks still to hand in. */
export function useCourseFilter(open: Item[], names: Map<number, string>, now: number) {
  const [chosen, setChosen] = useState<number>();
  const select = useRef<HTMLSelectElement>(null);
  const courses = new Map<number, { name: string; count: number }>();
  for (const { course } of open) {
    const found = courses.get(course.id);
    if (found) found.count++;
    else courses.set(course.id, { name: names.get(course.id) ?? course.name, count: 1 });
  }
  // Back to all when the course has nothing left, or when it is the only one that has.
  const course =
    chosen !== undefined && courses.size >= 2 && courses.has(chosen) ? chosen : undefined;
  if (course !== chosen) setChosen(course);
  const enough = open.length >= 8 && courses.size >= 2;
  const shown = (item: Item) => course === undefined || item.course.id === course;
  const hidden = open.filter((item) => !shown(item));

  const clear = () => {
    setChosen(undefined);
    if (enough) select.current!.focus();
    else document.querySelector<HTMLElement>('button.refresh')?.focus();
  };

  const line = (enough || course !== undefined) && (
    <>
      <label class="filter">
        {t('filterCourse')}
        <select
          ref={select}
          value={String(course ?? '')}
          // "0" is the items without a course; "" is all of them.
          onChange={({ currentTarget: { value } }) => setChosen(value ? Number(value) : undefined)}
        >
          <option value="">{t('filterAll')}</option>
          {[...courses]
            .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'he'))
            .map(([id, { name, count }]) => (
              <option key={id} value={String(id)}>
                {name} ({count})
              </option>
            ))}
        </select>
      </label>
      {/* Always there, or a screen reader misses what is put in it. */}
      <div role="status" class={course === undefined ? undefined : 'notice'}>
        {course !== undefined && (
          <>
            <p>
              {t('filterHidden')} <bdi>{hidden.length}</bdi>
            </p>
            {hidden.some((item) => item.at < now || dueSoon(item.at, now)) && (
              <p>{t('filterUrgent')}</p>
            )}
            <button type="button" onClick={clear}>
              {t('filterClear')}
            </button>
          </>
        )}
      </div>
    </>
  );

  return { shown, line };
}
