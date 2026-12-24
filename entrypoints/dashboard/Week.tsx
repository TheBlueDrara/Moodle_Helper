/** מערכת שעות: a column per day, the lessons of each course under it, and the calendar file. */
import { dayWords, israelDay } from '../../lib/israelTime';
import { t } from '../../lib/page';
import { savedState, type Slot, type Tab, type Week as Content } from '../../lib/tabs';
import type { Lesson, Saved } from '../../lib/yedion/schedule';
import {
  Box,
  clock,
  ConnectBox,
  Fold,
  fullDate,
  Group,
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
    <>
      <b>
        <bdi dir="ltr">
          {clock(slot.start)}
          {slot.end > slot.start && `–${clock(slot.end)}`}
        </bdi>
        {slot.isNew && <span class="new">{t('newMark')}</span>}
      </b>
      <Place slot={slot} />
      {slot.running && <span class="pill now-on">{t('meetingNow')}</span>}
    </>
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
  const state = savedState(
    lessons,
    (lessons?.items ?? []).filter((l) => l.end > now),
    7,
    now,
  );
  return (
    <>
      {access === false && <ConnectBox hint="weekConnectHint" />}
      {access && !lessons && (
        <div class="box">
          <p>{t('nextLessonsHint')}</p>
          <YedionLink button />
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
      {tab.days.length > 0 && (
        <div class="days dayhead" style={columns} aria-hidden="true">
          {tab.days.map((day) => (
            <span key={day} class={day === today ? 'today' : undefined}>
              <bdi>{shortDay(startOn(day))}</bdi>
            </span>
          ))}
        </div>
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
            <ul class="days" style={columns}>
              {days.map((day) => (
                <li class="slot num" key={day} style={{ '--d': String(tab.days.indexOf(day) + 1) }}>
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
                label={t('nextMoreLessons')}
                count={block.later.length}
                fresh={block.later.filter((s) => s.isNew).length}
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
      {lessons && (!!lessons.items.length || !lessons.unreadable) && (
        <div class="foot">
          <p class="muted">
            {t('testsReadAt')} <bdi>{fullDate(lessons.readAt)}</bdi>
          </p>
        </div>
      )}
    </>
  );
}
