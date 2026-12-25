import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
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
import { useNotebook } from './Notebook';
import { Star, usePack } from './Pack';
import {
  Box,
  ColHead,
  CourseCard,
  Group,
  mediumDay,
  names,
  NewCount,
  Row,
  Title,
  useKeptOrder,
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
  const notebook = useNotebook(look.baseUrl);
  const opened = useRef(new Set<string>()).current;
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

  /** What the card needs to know about a course. */
  function sorted(block: Block<Content>) {
    const everything = block.sections.flatMap((s) => s.files);
    // A row hidden from here stays until the tab is left.
    const recent = recentFiles(everything, Date.now(), (f) => !f.hidden || kept.has(f.id));
    // New, recent, with a pack, the rest.
    const rank = everything.some((f) => f.isNew)
      ? 0
      : recent.length
        ? 1
        : block.pack.length
          ? 2
          : 3;
    return { key: block.key, block, everything, recent, rank };
  }
  type Sorted = ReturnType<typeof sorted>;

  const shown = useKeptOrder(
    tab.blocks.map(sorted).sort((a, b) => a.rank - b.rank),
    open,
    loaded && !!files.list,
  );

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

  function card(course: Sorted) {
    const { block, everything, recent } = course;
    const { key, pack: packed } = block;
    const openable = everything.some(onScreen) || packed.length > 0;
    const count = everything.filter(counted).length;
    const fresh = block.fresh.filter(counted).length + packed.filter((row) => row.isNew).length;
    const latest = recent.find(counted);
    return (
      <CourseCard
        key={key}
        look={block.courseGone ? { ...look, colors: {} } : look}
        course={block.course}
        name={block.name}
        id={key}
        opened={opened}
        lines={
          openable ? (
            <>
              <span class="card-line">
                <span class="muted">
                  {count === 1 ? t('filesCountOne') : `${count} ${t('filesCount')}`}
                </span>
                <NewCount n={fresh} />
              </span>
              {latest && (
                <span class="card-next shut">
                  {t(latest.isNew ? 'newMark' : 'filesUpdated')}: <bdi>{latest.name}</bdi>
                </span>
              )}
              {packed.length > 0 && (
                <span class="card-line shut">
                  <span aria-hidden="true">★ </span>
                  <bdi>{packed.length}</bdi> {t('packStar')}
                </span>
              )}
            </>
          ) : (
            <span class="card-line muted">{t('filesAllHidden')}</span>
          )
        }
      >
        {openable && (
          <>
            {block.courseGone && <p class="muted line">{t('packCourseGone')}</p>}
            {notebook.card(block)}
            {recentPart(course)}
            {pack.part(block, type, inSection)}
            {allFiles(course)}
          </>
        )}
      </CourseCard>
    );
  }

  return (
    <div ref={pack.panel}>
      <p class="sr" role="status">
        {pack.status}
      </p>
      {notebook.status}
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
        {/* Stays mounted: open cards and typed notes. */}
        <div hidden={filtering}>
          {tab.blocks.length > 0 && <ColHead titles={['colName', 'colSection', 'colType']} />}
          {shown.length > 0 && <div class="cards">{shown.map(card)}</div>}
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
