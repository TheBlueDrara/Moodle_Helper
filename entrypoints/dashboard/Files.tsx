import { t } from '../../lib/page';
import type { FileEntry, Files as Content, Tab } from '../../lib/tabs';
import { Star, usePack } from './Pack';
import { Box, Fold, Group, names, Row, Title, type Look } from './parts';
import { Search, typeKey, type useSearchList } from './Search';

const SHOWN = 5;

const type = (file: FileEntry) => (
  <span class="muted">{file.module && t(typeKey(file.module))}</span>
);

interface Props {
  look: Look;
  tab: Tab<Content>;
  files: ReturnType<typeof useSearchList>;
  courses: Parameters<typeof Search>[0]['courses'];
  /** The tracker loaded. */
  loaded: boolean;
  total: number;
}

export function Files({ look, tab, files, courses, loaded, total }: Props) {
  const pack = usePack(look.baseUrl);
  const sectionOf = (file: FileEntry, sections: Content['sections']) =>
    sections.find((s) => s.files.some((f) => f.key === file.key))?.name;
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
      <Search look={look} files={files} courses={courses} />
      {tab.blocks.map((block) => {
        const all = block.sections.reduce((sum, s) => sum + s.files.length, 0);
        return (
          <Group
            key={block.key}
            look={block.courseGone ? { ...look, colors: {} } : look}
            course={block.course}
            name={block.name}
          >
            {block.courseGone && <p class="muted line">{t('packCourseGone')}</p>}
            <ul>
              {block.fresh.slice(0, SHOWN).map((file) => (
                <Row
                  key={file.key}
                  title={
                    <div class="starred">
                      <Star name={file.name} onPress={(star) => pack.toggle(block, file, star)} />
                      <div>
                        <Title title={file.name} url={file.url} isNew />
                      </div>
                    </div>
                  }
                  middle={<bdi>{sectionOf(file, block.sections)}</bdi>}
                  end={type(file)}
                />
              ))}
            </ul>
            {pack.part(block)}
            {all > 0 && (
              <Fold
                label={t('filesAll')}
                count={all}
                fresh={Math.max(0, block.fresh.length - SHOWN)}
                at={`fold-${block.key}`}
              >
                {!block.pack.length && <p class="muted">{t('packHint')}</p>}
                {block.sections.map((section) => (
                  <div class="sect" key={section.name ?? ''}>
                    {section.name && (
                      <h3>
                        <bdi>{section.name}</bdi>
                      </h3>
                    )}
                    <ul>
                      {section.files.map((file) => (
                        <li key={file.key}>
                          <Star
                            name={file.name}
                            packed={file.packed}
                            onPress={(star) =>
                              pack.toggle(block, { ...file, section: section.name }, star)
                            }
                          />
                          <span>
                            <a href={file.url} target="_blank" rel="noreferrer" dir="auto">
                              <bdi>{file.name}</bdi>
                            </a>{' '}
                            {/* Most are files: naming only the others keeps the list short. */}
                            {file.module !== 'resource' && type(file)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </Fold>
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
    </div>
  );
}
