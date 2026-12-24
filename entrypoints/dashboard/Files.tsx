import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../lib/page';
import { recentFiles, type FileEntry, type Files as Content, type Tab } from '../../lib/tabs';
import { Star, usePack } from './Pack';
import { Box, ColHead, Fold, Group, mediumDay, names, Row, Title, type Look } from './parts';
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
        end={
          <div class="acts">
            {hideButton(file)}
            {type(file.module)}
          </div>
        }
      />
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
      <Search
        look={look}
        files={files}
        courses={courses}
        extra={
          hiddenCount > 0 && (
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
          )
        }
      >
        {tab.blocks.length > 0 && <ColHead titles={['colName', 'colSection', 'colType']} />}
        {tab.blocks.map((block) => {
          const everything = block.sections.flatMap((s) => s.files);
          const all = everything.filter(counted).length;
          // A row hidden from here stays until the tab is left.
          const recent = recentFiles(everything, Date.now(), (f) => !f.hidden || kept.has(f.id));
          return (
            <Group
              key={block.key}
              look={block.courseGone ? { ...look, colors: {} } : look}
              course={block.course}
              name={block.name}
            >
              {block.courseGone && <p class="muted line">{t('packCourseGone')}</p>}
              {recent.length > 0 && (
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
              )}
              {pack.part(block, type, inSection)}
              {everything.some(onScreen) ? (
                <Fold
                  label={t('filesAll')}
                  count={all}
                  fresh={
                    block.fresh.filter((f) => counted(f) && !recent.some((r) => r.id === f.id))
                      .length
                  }
                  at={`fold-${block.key}`}
                >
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
                                (star) =>
                                  pack.toggle(block, { ...file, section: section.name }, star),
                                <a href={file.url} target="_blank" rel="noreferrer" dir="auto">
                                  <bdi>{file.name}</bdi>
                                </a>,
                              ),
                            )}
                          </ul>
                        </div>
                      ),
                  )}
                </Fold>
              ) : (
                everything.length > 0 && <p class="muted line">{t('filesAllHidden')}</p>
              )}
            </Group>
          );
        })}
        {!tab.blocks.length && total > 0 && tab.empty.length === total && <Box text="filesEmpty" />}
        {tab.blocks.length > 0 && tab.empty.length > 0 && (
          <div class="foot">
            <p class="muted">
              {t('filesNone')} {names(tab.empty)}.
            </p>
          </div>
        )}
      </Search>
    </div>
  );
}
