import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { courseUrl } from '../../lib/moodle/search';
import { t } from '../../lib/page';
import {
  filterByDate,
  recentFiles,
  type Block,
  type FileEntry,
  type Files as Content,
  type Tab,
} from '../../lib/tabs';
import { ALL_DATES, DateLine, DateStatus, useHeld } from './DateFilter';
import { Star, usePack } from './Pack';
import {
  Box,
  colorClass,
  ColHead,
  Fold,
  Group,
  mediumDay,
  names,
  NewCount,
  Row,
  Summary,
  Title,
  type Look,
} from './parts';
import { inSection, Search, type, type useSearchList } from './Search';

interface Props {
  look: Look;
  tab: Tab<Content>;
  files: ReturnType<typeof useSearchList>;
  courses: Parameters<typeof Search>[0]['courses'];
  /** The tracker loaded. */
  loaded: boolean;
  total: number;
  /** This tab is the one on screen. */
  open: boolean;
}

export function Files({ look, tab, files, courses, loaded, total, open }: Props) {
  const pack = usePack(look.baseUrl);
  const [ticked, setTicked] = useState(false);
  // Never saved: a forgotten filter must not hide anything after a reload.
  const [range, setRange] = useState(ALL_DATES);
  // Files hidden here since the tab was opened: their rows stay, so nothing moves under the mouse.
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const hiddenCount = tab.blocks
    .flatMap((block) => block.sections.flatMap((s) => s.files))
    .filter((f) => f.hidden).length;
  useEffect(() => {
    if (!open) setKept(new Set());
  }, [open]);
  useEffect(() => {
    if (!hiddenCount) setTicked(false);
  }, [hiddenCount]);
  const counted = (file: FileEntry) => ticked || !file.hidden;
  const onScreen = (file: FileEntry) => counted(file) || kept.has(file.id);
  const sectionOf = (file: FileEntry, sections: Content['sections']) =>
    sections.find((s) => s.files.some((f) => f.key === file.key))?.name;

  function hideButton(file: FileEntry) {
    return (
      !file.packed && (
        <button
          type="button"
          class={file.hidden ? 'hide off' : 'hide'}
          aria-label={`${t(file.hidden ? 'unhide' : 'hide')}: ${file.name}`}
          // The second click of a double click must not undo the first.
          onClick={(e) => {
            if (e.detail > 1) return;
            // Before the save: the new data may arrive first, and the row must still be there.
            setKept((ids) => new Set(ids).add(file.id));
            void pack.hide(file, !file.hidden);
          }}
        >
          {t(file.hidden ? 'unhide' : 'hide')}
        </button>
      )
    );
  }

  function row(
    file: FileEntry,
    star: (star: HTMLElement) => void,
    name: ComponentChildren,
    middle?: ComponentChildren,
    titleClass?: string,
    under?: ComponentChildren,
  ) {
    const placeholder = file.hidden && !ticked;
    return (
      <Row
        key={file.key}
        title={
          <div class="starred">
            {placeholder ? (
              <span class="star" />
            ) : (
              <Star name={file.name} packed={file.packed} onPress={star} />
            )}
            {placeholder ? (
              <div class="dim">
                <span class={titleClass}>
                  {t('fileHidden')} <bdi>{file.name}</bdi>
                </span>
              </div>
            ) : (
              <div class={file.hidden ? 'dim' : undefined}>{name}</div>
            )}
          </div>
        }
        middle={middle}
        under={under}
        end={
          <div class="acts">
            {hideButton(file)}
            {type(file.module)}
          </div>
        }
      />
    );
  }

  /** What a block and a card both need to know about a course. */
  function sorted(block: Block<Content>) {
    const everything = block.sections.flatMap((s) => s.files);
    // A row hidden from here stays until the tab is left.
    const recent = recentFiles(everything, Date.now(), (f) => !f.hidden || kept.has(f.id));
    const full = block.pack.length > 0 || !!block.courseGone || recent.length > 0;
    return { block, everything, recent, full };
  }
  type Sorted = ReturnType<typeof sorted>;

  // Full or card, and the order, stay as first seen: nothing moves while the tab is open.
  const fixed = useRef(new Map<string, boolean>());
  if (!open) fixed.current.clear();
  let shown = tab.blocks.map(sorted);
  if (open && loaded && files.list) {
    const seen = fixed.current;
    for (const { block, full } of shown) if (!seen.has(block.key)) seen.set(block.key, full);
    const order = [...seen.keys()];
    shown = shown
      .map((s) => ({ ...s, full: seen.get(s.block.key)! }))
      .sort((a, b) => order.indexOf(a.block.key) - order.indexOf(b.block.key));
  }
  const blocks = shown.filter((s) => s.full);
  const cards = shown.filter((s) => !s.full);

  function recentPart({ block, recent }: Sorted) {
    return (
      recent.length > 0 && (
        <div class="part recent">
          <h3>{t('filesRecent')}</h3>
          <ul>
            {recent.map((file) =>
              row(
                file,
                (star) => pack.toggle(block, file, star),
                <Title
                  title={file.name}
                  url={file.url}
                  isNew={file.isNew}
                  sub={
                    file.seen !== undefined && (
                      <>
                        {t('fileFound')}
                        <bdi>{mediumDay(file.seen)}</bdi>
                      </>
                    )
                  }
                />,
                inSection(sectionOf(file, block.sections)),
                'title',
              ),
            )}
          </ul>
        </div>
      )
    );
  }

  function allFiles({ block }: Sorted) {
    return (
      <>
        {!block.pack.length && <p class="muted">{t('packHint')}</p>}
        {block.sections.map(
          (section) =>
            section.files.some(onScreen) && (
              <div class="sect" key={section.name ?? ''}>
                <h3>
                  <bdi>{section.name ?? t('filesOther')}</bdi> (
                  <bdi>{section.files.filter(counted).length}</bdi>)
                </h3>
                <ul>
                  {section.files.filter(onScreen).map((file) =>
                    row(
                      file,
                      (star) => pack.toggle(block, { ...file, section: section.name }, star),
                      <a href={file.url} target="_blank" rel="noreferrer" dir="auto">
                        <bdi>{file.name}</bdi>
                      </a>,
                    ),
                  )}
                </ul>
              </div>
            ),
        )}
      </>
    );
  }

  const all = tab.blocks.flatMap((b) => b.sections.flatMap((s) => s.files));
  const wasNew = useHeld(all);
  const result = filterByDate(all.filter(onScreen), range, Date.now(), 'back', (file) => ({
    at: file.seen,
    isNew: wasNew(file),
    drop: true,
  }));
  const { filtering } = result;
  const inRange = new Set(result.shown);
  const undated = result.hidden.some((f) => f.seen === undefined);

  /** While filtering: a block per course with the files that fit, in the order of the tab. */
  function filtered() {
    const found = shown
      .map((s) => ({ ...s, files: s.everything.filter((f) => inRange.has(f)) }))
      .filter((s) => s.files.length);
    if (!found.length) return <Box text="filesDatesEmpty" />;
    return (
      <>
        <ColHead titles={['colName', 'colSection', 'colType']} />
        {found.map(({ block, files }) => (
          <Group key={block.key} look={look} course={block.course} name={block.name}>
            <div class="part recent filtered">
              <ul>
                {files.map((file) => {
                  const section = sectionOf(file, block.sections);
                  return row(
                    file,
                    (star) => pack.toggle(block, { ...file, section }, star),
                    // One line, so that hiding it moves no other row.
                    <Title title={file.name} url={file.url} isNew={file.isNew} plain />,
                    inSection(section),
                    'title',
                    pack.question(block, file),
                  );
                })}
              </ul>
            </div>
          </Group>
        ))}
      </>
    );
  }

  function group(course: Sorted) {
    const { block, everything, recent } = course;
    return (
      <Group
        key={block.key}
        look={block.courseGone ? { ...look, colors: {} } : look}
        course={block.course}
        name={block.name}
      >
        {block.courseGone && <p class="muted line">{t('packCourseGone')}</p>}
        {recentPart(course)}
        {pack.part(block, type, inSection)}
        {everything.some(onScreen) ? (
          <Fold
            label={t('filesAll')}
            count={everything.filter(counted).length}
            fresh={
              block.fresh.filter((f) => counted(f) && !recent.some((r) => r.id === f.id)).length
            }
            at={`fold-${block.key}`}
          >
            {allFiles(course)}
          </Fold>
        ) : (
          everything.length > 0 && <p class="muted line">{t('filesAllHidden')}</p>
        )}
      </Group>
    );
  }

  function card(course: Sorted) {
    const { block, everything, recent } = course;
    const { key, pack: packed } = block;
    const name = (
      <h2 title={block.course?.fullName}>
        <bdi>{block.course?.name ?? block.name}</bdi>
      </h2>
    );
    const classes = `item course-card ${colorClass(look, block.course)}`;
    if (!everything.some(onScreen) && !packed.length) {
      return (
        <div key={key} class={`${classes} none-shown`}>
          {name}
          <p class="muted">{t('filesAllHidden')}</p>
        </div>
      );
    }
    const count = everything.filter(counted).length;
    return (
      <details key={key} class={classes}>
        <Summary at={`fold-${key}`}>
          {name}
          <span class="muted">
            {count === 1 ? t('filesCountOne') : `${count} ${t('filesCount')}`}
            {/* Only when found while the tab is open: else the course is a block. */}
            {recent.some((f) => !f.isNew) && ` · ${t('filesUpdated')}`}
            <NewCount n={block.fresh.filter(counted).length} />
          </span>
        </Summary>
        <div class="inside">
          <p class="line">
            {block.course ? (
              <a href={courseUrl(look.baseUrl, block.course.id)} target="_blank" rel="noreferrer">
                {t('filesOpenCourse')}
              </a>
            ) : (
              <span class="muted">{t('courseUnknown')}</span>
            )}
          </p>
          {recentPart(course)}
          {pack.part(block, type, inSection)}
          {allFiles(course)}
        </div>
      </details>
    );
  }

  return (
    <div ref={pack.panel}>
      <p class="sr" role="status">
        {pack.status}
      </p>
      {pack.failed && (
        <p class="notice pack-failed" role="alert">
          {t('saveFailed')}
        </p>
      )}
      {!loaded && !files.list && <Box text="coursesNotLoaded" />}
      <DateStatus filtering={filtering} count={result.shown.length} />
      <Search
        look={look}
        files={files}
        courses={courses}
        extra={
          all.length > 0 && (
            <>
              {hiddenCount > 0 && (
                <label class="show-hidden">
                  <input
                    type="checkbox"
                    checked={ticked}
                    onChange={(e) => {
                      setTicked(e.currentTarget.checked);
                      setKept(new Set());
                    }}
                  />
                  <span>
                    {t('showHidden')} (<bdi>{hiddenCount}</bdi>)
                  </span>
                </label>
              )}
              <DateLine
                label="filesDate"
                direction="back"
                noMonth
                range={range}
                onChange={setRange}
                result={result}
              >
                {undated && <span class="muted">{t('filesUndated')}</span>}
              </DateLine>
            </>
          )
        }
      >
        {filtering && filtered()}
        {/* Stays mounted: open folds and typed notes. */}
        <div hidden={filtering}>
          {tab.blocks.length > 0 && <ColHead titles={['colName', 'colSection', 'colType']} />}
          {blocks.map(group)}
          {blocks.length > 0 && cards.length > 0 && <h2 class="rest">{t('filesRest')}</h2>}
          {cards.length > 0 && <div class="cards">{cards.map(card)}</div>}
          {!tab.blocks.length && total > 0 && tab.empty.length === total && (
            <Box text="filesEmpty" />
          )}
          {tab.blocks.length > 0 && tab.empty.length > 0 && (
            <div class="foot">
              <p class="muted">
                {t('filesNone')} {names(tab.empty)}.
              </p>
            </div>
          )}
        </div>
      </Search>
    </div>
  );
}
