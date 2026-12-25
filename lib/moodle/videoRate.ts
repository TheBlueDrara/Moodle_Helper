/** The numbers of the smaller copy (docs/VIDEO.md). 1 MB is 1,000,000 bytes everywhere. */
export const LIMIT = 200_000_000;
/** Well under the limit: the encoder overshoots. */
export const AIM = 165_000_000;
const MIN_RATE = 40_000;

/**
 * The picture's bit rate and frame rate. Undefined: too long to fit. No frame rate: the source's own,
 * which is never raised.
 */
export function plan(
  source: { seconds: number; bytes: number; audioRate: number; fps: number },
  aim = AIM,
) {
  const { seconds, bytes, audioRate, fps } = source;
  const own = (bytes * 8) / seconds - audioRate;
  const bitrate = Math.round(Math.min(own, (aim * 8) / seconds - audioRate));
  if (!(bitrate >= MIN_RATE)) return undefined;
  const lower = bitrate < 150_000 ? 5 : 10;
  return { bitrate, frameRate: fps > lower ? lower : undefined };
}

/** The rate to set when `set` came out at `got` and `wanted` is the aim. Never higher than before. */
export const corrected = (set: number, wanted: number, got: number) =>
  Math.round(Math.max(MIN_RATE, Math.min(set, (set * wanted) / got)));

/** The trial pieces, as start and end in seconds. */
export function pieces(seconds: number): [number, number][] {
  const at = seconds > 100 ? [0.2, 0.5, 0.8] : [seconds > 20 ? 0.5 : 0];
  return at.map((part) => {
    const start = seconds * part;
    return [start, Math.min(seconds, start + 20)];
  });
}

export const megabytes = (bytes: number) => Math.ceil(bytes / 1_000_000);

/** `0`: under a minute. */
export const minutesLeft = (seconds: number) => (seconds < 45 ? 0 : Math.round(seconds / 60) || 1);

export type Kind = 'small' | 'sound';

/** What the dashboard sends to the injected script, once. */
export interface Start {
  kind: Kind;
  url: string;
  name: string;
  limit: number;
}

/** What the script sends back. All but `progress` end the job. */
export type Note =
  | { type: 'progress'; done: number }
  | { type: 'done'; bytes: number }
  | { type: 'small'; bytes: number }
  | { type: 'tooLong' | 'noSound' | 'unsupported' | 'failed' };

export const PORT = 'videoJob';
