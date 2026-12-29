/** All the recordings of a course (docs/VIDEO.md): the numbers and words that need no browser. */
import { t } from '../page';
import type { Recording, View } from './recordings';
import { videoName } from './videoFile';

export type Quality = 'full' | 'small' | 'sound';

/** How one recording of the queue ended. All but `done` and `over` are why it did not come. */
export type End =
  'done' | 'over' | 'page' | 'noVideo' | 'noSound' | 'save' | 'failed' | 'unsupported';

/** The parts of a long lesson that were saved, and in how many it is made. */
export interface Saved {
  of: number;
  sizes: number[];
}

export const came = (end: End) => end === 'done' || end === 'over';
export const canRetry = (end: End) => !came(end) && !['noSound', 'unsupported'].includes(end);

/** The asked view, and a lesson without it gives the one it has. */
export function pickLink(links: Recording['links'], view: View) {
  const usable = links.filter((l): l is { view?: View; url: string } => !!l.url);
  return usable.find((l) => l.view === view) ?? usable[0];
}

/** From this many the note says that there are many; from two, that it takes time. */
const MANY = 5;
/** MB of a minute in full quality, and minutes a recording takes to make smaller or to its sound. */
const PER = { full: 3, small: 5, sound: 2 };

const isolated = (text: string) => `\u2066${text}\u2069`;

/** The panel's note: the size in full quality, else the time. `lengths` in seconds. */
export function estimate(quality: Quality, lengths: (number | undefined)[]) {
  const n = lengths.length;
  if (!n) return '';
  const many = n >= MANY ? t('recAllMany') : n > 1 ? t('recAllLong') : '';
  let amount: string;
  if (quality === 'full') {
    const mb = Math.round(lengths.reduce<number>((sum, s) => sum + (s ?? 0) / 60, 0) * PER.full);
    const size = isolated(mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`);
    const word = t(lengths.includes(undefined) ? 'recAllAtLeast' : 'recAllAbout');
    // No length at all says nothing about the size.
    if (!mb) return many && `${many}.`;
    amount = `${word} ${size}.`;
  } else {
    const minutes = n * PER[quality];
    const hours = Math.ceil(minutes / 60);
    const time =
      minutes <= 60
        ? `${minutes} ${t('recMinutes')}`
        : hours === 2
          ? t('recAllTwoHours')
          : `${hours} ${t('recAllHours')}`;
    amount = `${t('recAllUpTo')} ${time} ${t('recAllAbout')}.`;
  }
  return many ? `${many}: ${amount}` : amount;
}

/** The file names. Two alike, as two groups on one day, get their group; Chrome numbers the rest. */
export function queueNames(
  list: { parts: (string | undefined)[]; group: string }[],
  extension: string,
) {
  const plain = list.map((l) => videoName(l.parts, extension));
  return plain.map((name, i) =>
    plain.indexOf(name) === plain.lastIndexOf(name)
      ? name
      : videoName([...list[i]!.parts, list[i]!.group], extension),
  );
}

/** "1 מתוך 2", or "1 עד 2 מתוך 3": which parts of a long lesson were saved. */
const range = ({ of, sizes }: Saved) =>
  `${sizes.length === 1 ? 1 : `1 ${t('recAllUpTo')} ${sizes.length}`} ${t('recOf')} ${of}`;

export const savedParts = (saved: Saved) =>
  `${t(saved.sizes.length === 1 ? 'jobPart' : 'jobParts')} ${range(saved)}`;

/** Why a recording that was saved only in part is among those that did not come. */
export const onlyParts = (saved: Saved) =>
  `${t(saved.sizes.length === 1 ? 'jobOnlyOne' : 'jobOnlyMany')} ${range(saved)}.`;

/**
 * What the end of the queue says, sentence by sentence. `cut`: of the one that a stop broke.
 * `some`: of a recording, only some parts were saved.
 */
export function summary(ends: End[], total: number, stopped: boolean, cut?: Saved, some = !!cut) {
  const done = ends.filter(came).length;
  const over = ends.filter((e) => e === 'over').length;
  const all = done === total;
  const count =
    all && total === 1
      ? t('recAllGotOne')
      : all
        ? `✓ ${total} ${t('recAllGotMany')}`
        : !done
          ? t(some ? 'recAllGotNoneWhole' : 'recAllGotNone')
          : done === 1
            ? `${t('recAllOneOf')} ${total}.`
            : `${t('recAllSome')} ${done} ${t('recOf')} ${total} ${t('recCount')}.`;
  return [
    stopped && !all && t('recAllStopped'),
    count,
    over === 1 ? t('recAllOverOne') : over > 1 && `${over} ${t('recAllOverMany')}`,
    stopped && cut && `${t('recAllLastCut')} ${onlyParts(cut)}`,
  ]
    .filter(Boolean)
    .join(' ');
}
