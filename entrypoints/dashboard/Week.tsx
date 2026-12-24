/** מערכת שעות: a column per day, the lessons of each course under it, and the calendar file. */
import { ChangeLink } from '../../components/Page';
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import { savedState, type Slot, type Tab, type Week as Content } from '../../lib/tabs';
import type { Lesson, Saved } from '../../lib/yedion/schedule';
import {
  Box,
  clock,
  ColHead,
  ConnectBox,
  Fold,
  fullDate,
  Group,
  names,
  Notice,
  shortDay,
  YedionLink,
  type Look,
} from './parts';

/** Where a lesson is: its room, and its Zoom link when it has one. */
function Place({ slot }: { slot: Slot }) {
  return (
    <span class="muted">
      {slot.room && <bdi>{slot.room}</bdi>}
      {slot.url && (
        <>
          {slot.room && ' · '}
          <a href={slot.url} target="_blank" rel="noreferrer" aria-label={`Zoom: ${slot.title}`}>
            Zoom
          </a>
        </>
      )}
    </span>
  );
}

function Time({ slot }: { slot: Slot }) {
  return (
    <div class="lesson">
      <b>
        <bdi dir="ltr">
          {clock(slot.start)}
          {slot.end > slot.start && `–${clock(slot.end)}`}
        </bdi>
        {slot.isNew && <span class="new">{t('newMark')}</span>}
      </b>
      <Place slot={slot} />
      {slot.running && <span class="pill now-on">{t('meetingNow')}</span>}
      {slot.change && (
        <div class="change-line">
          <ChangeLink change={slot.change} />
        </div>
      )}
    </div>
  );
}

interface Props {
  look: Look;
  tab: Tab<Content> & { days: number[] };
  now: number;
  access?: boolean;
  lessons?: Saved<Lesson>;
}

export function Week({ look, tab, now, access, lessons }: Props) {
  const all = tab.blocks.flatMap((b) => [...b.lessons, ...b.later]);
  const startOn = (day: number) => all.find((s) => s.day === day)!.start;
  const today = israelDay(now);
  const columns = { '--n': String(tab.days.length) };
  const column = tab.days.indexOf(today) + 1;
  const state = savedState(
    lessons,
    (lessons?.items ?? []).filter((l) => l.end > now),
    7,
    now,
  );
  // No timetable to show, so whatever is on screen is Moodle's meetings.
  const zoomOnly =
    access === false ||
    (access && !lessons) ||
    !!state?.past ||
    (!!lessons?.unreadable && !lessons.items.length);
  // A block without a matched course could be any of the courses with no lessons.
  const named =
    !zoomOnly && tab.empty.length > 0 && tab.blocks.length > 0 && tab.blocks.every((b) => b.course);
  const read = !!lessons && (!!lessons.items.length || !lessons.unreadable);
  return (
    <>
      {access === false && <ConnectBox hint="weekConnectHint" />}
      {access && !lessons && (
        <div class="notice">
          <p>
            <strong>{t('weekMissing')}</strong>
          </p>
          <p>{t('nextLessonsHint')}</p>
          <p>
            <YedionLink button />
          </p>
        </div>
      )}
      {lessons?.unreadable && (
        <Notice text="nextUnreadable">
          <YedionLink />
        </Notice>
      )}
      {state?.past && (
        <Notice text="nextLessonsPast">
          <YedionLink />
        </Notice>
      )}
      {state?.old && !lessons!.unreadable && (
        <Notice text="nextOld">
          <YedionLink />
        </Notice>
      )}
      {zoomOnly && tab.blocks.length > 0 && <h3 class="zoom-only">{t('weekZoomOnly')}</h3>}
      {tab.days.length > 0 && (
        <ColHead>
          <div class="days" style={columns}>
            {tab.days.map((day) => (
              <span key={day} class={day === today ? 'today' : undefined}>
                <bdi>{shortDay(startOn(day))}</bdi>
              </span>
            ))}
          </div>
        </ColHead>
      )}
      {tab.blocks.map((block) => {
        const first = block.lessons[0] ?? block.later[0]!;
        const days = [...new Set(block.lessons.map((s) => s.day))];
        return (
          <Group
            key={block.key}
            look={look}
            course={block.course}
            name={block.name}
            aside={<p class="muted">{dayWords(first.start, now, t('locale')).day}</p>}
          >
            <ul
              class={column ? 'days has-today' : 'days'}
              style={{ ...columns, '--today': String(column) }}
            >
              {days.map((day) => (
                <li
                  class={day === today ? 'slot num today' : 'slot num'}
                  key={day}
                  style={{ '--d': String(tab.days.indexOf(day) + 1) }}
                >
                  <span class="day">
                    <bdi>{shortDay(startOn(day))}</bdi>
                  </span>
                  {block.lessons
                    .filter((s) => s.day === day)
                    .map((slot) => (
                      <Time key={slot.key} slot={slot} />
                    ))}
                </li>
              ))}
            </ul>
            {block.later.length > 0 && (
              <Fold
                label={t(zoomOnly ? 'moreZoom' : 'nextMoreLessons')}
                count={block.later.length}
                fresh={block.later.filter((s) => s.isNew).length}
                note={block.later.some((s) => s.change) && t('lessonChange')}
              >
                <ul>
                  {block.later.map((slot) => (
                    <li class="later num" key={slot.key}>
                      <bdi>{shortDay(slot.start)}</bdi> <Time slot={slot} />
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
          </Group>
        );
      })}
      {!tab.blocks.length && lessons && !lessons.unreadable && !lessons.items.length && (
        <Box text="nextNoLessons" />
      )}
      {(tab.blocks.length > 0 || read) && (
        <div class="foot">
          {/* Also with no mark on screen: that must never read as "nothing changed". */}
          {tab.blocks.length > 0 && <p class="muted">{t('lessonChangeHint')}</p>}
          {read && (
            <>
              {named && (
                <p class="muted">
                  {t('weekNone')} {names(tab.empty)}.
                </p>
              )}
              <p class="muted">
                {t('testsReadAt')} <bdi>{fullDate(lessons.readAt)}</bdi>
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}
