/**
 * The smaller copy and the sound, with mediabunny. Only for the script that is injected into the
 * video tab: no page of the extension may import this.
 */
import {
  ALL_FORMATS,
  AudioSampleSource,
  BufferSource,
  BufferTarget,
  canEncodeVideo,
  Conversion,
  EncodedPacketSink,
  Input,
  Mp4OutputFormat,
  Output,
  UrlSource,
  type ConversionOptions,
} from 'mediabunny';
import { corrected, partsOf, pieces, plan, type Note, type Start } from './videoRate';

type Result = Exclude<Note, { type: 'progress' | 'done' }> | Uint8Array<ArrayBuffer>;

/**
 * The finished file, or why there is none. `stop` cancels: the reading ends and the promise rejects.
 * The sound is always copied as it is, never encoded again. A lesson too long for one file is made
 * one part at a time, and `progress` is told how many there are.
 */
export async function convert(
  { kind, url, limit, part }: Start,
  progress: (done: number, of?: number) => void,
  stop: AbortSignal,
): Promise<Result> {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  let running: Conversion | undefined;
  stop.addEventListener('abort', () => {
    void running?.cancel();
    input.dispose();
  });

  let parts = 1;
  const whole = (done: number) => progress((part - 1 + done) / parts, parts);

  async function run(
    options: Omit<ConversionOptions, 'input' | 'output'>,
    onProgress: (done: number) => void = whole,
  ) {
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new BufferTarget(),
    });
    const conversion = await Conversion.init({
      input,
      output,
      showWarnings: false,
      ...options,
    });
    stop.throwIfAborted();
    // A track that was left out without being asked for would be a file that misses something.
    const lost = conversion.discardedTracks.some((d) => d.reason !== 'discarded_by_user');
    if (!conversion.isValid || lost) return undefined;
    // A part whose sound can't be copied is a failure, not a reason to encode it.
    if (parts > 1 && output.tracks.some((t) => t.source instanceof AudioSampleSource)) {
      throw new Error('sound would be encoded');
    }
    running = conversion;
    conversion.onProgress = onProgress;
    await conversion.execute();
    stop.throwIfAborted();
    return new Uint8Array(output.target.buffer!);
  }

  try {
    const audio = await input.getPrimaryAudioTrack();
    if (kind === 'sound') {
      if (!audio) return { type: 'noSound' };
      const copy = await run({ tracks: 'primary', video: { discard: true } });
      return copy ?? { type: 'failed' };
    }
    const bytes = await input.source.getSize();
    if (bytes <= limit) return { type: 'small', bytes };
    const video = await input.getPrimaryVideoTrack();
    if (!video || typeof VideoEncoder === 'undefined') return { type: 'unsupported' };
    const seconds = await input.computeDuration();
    // Of the whole: in a real lesson the first seconds were 63 kbps and the average 76.
    const audioRate = audio ? (await audio.computePacketStats()).averageBitrate : 0;
    const fps = (await video.computePacketStats(100)).averagePacketRate;
    parts = partsOf({ seconds, audioRate });
    // Said at once, so that the bar can tell.
    if (parts > 1) whole(0);
    // The same in every run: the sound packet that plays at that moment.
    const cut = async (k: number) => {
      const at = (k * seconds) / parts;
      const packet = audio && (await new EncodedPacketSink(audio).getPacket(at));
      return packet ? packet.timestamp : at;
    };
    const from = part > 1 ? await cut(part - 1) : undefined;
    const to = part < parts ? await cut(part) : undefined;
    const length = (to ?? seconds) - (from ?? 0);
    // The first part keeps the default, which also takes the sound from before zero. A later one
    // must not reach back for it, and the margin keeps a rounded packet end inside.
    const cutting: Pick<ConversionOptions, 'trim' | 'copy'> =
      parts === 1
        ? {}
        : part === 1
          ? { trim: { end: to } }
          : {
              trim: { start: from, end: to === undefined ? undefined : to + 1e-6 },
              copy: { boundaryPolicy: 'shrink' },
            };
    const first = plan({ seconds: seconds / parts, bytes: bytes / parts, audioRate, fps });
    const { frameRate } = first;
    const options = (bitrate: number) => ({
      codec: 'avc' as const,
      bitrate,
      frameRate,
      keyFrameInterval: 10,
      forceTranscode: true,
    });
    const size = {
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
    };
    if (!(await canEncodeVideo('avc', { ...size, bitrate: first.bitrate })))
      return { type: 'unsupported' };
    let trialBits = 0;
    let trialSeconds = 0;
    for (const [start, end] of pieces(length)) {
      const piece = await run(
        {
          tracks: 'primary',
          video: options(first.bitrate),
          audio: { discard: true },
          trim: { start: (from ?? 0) + start, end: (from ?? 0) + end },
        },
        // Alive, but nothing of this part is done yet.
        () => whole(0),
      );
      if (!piece) return { type: 'unsupported' };
      const made = new Input({ source: new BufferSource(piece), formats: ALL_FORMATS });
      trialSeconds += await made.computeDuration();
      trialBits += piece.byteLength * 8;
      made.dispose();
    }
    const bitrate = corrected(first.bitrate, first.bitrate, trialBits / trialSeconds);
    const make = (rate: number) => run({ tracks: 'primary', video: options(rate), ...cutting });
    const small = await make(bitrate);
    if (!small) return { type: 'unsupported' };
    if (small.byteLength <= limit) return small;
    // The pieces were quieter than the lesson. Once more, by what the file really came out at.
    const got = (small.byteLength * 8) / length - audioRate;
    const lower = corrected(bitrate, first.bitrate, got);
    if (lower === bitrate) return small;
    return (await make(lower)) ?? small;
  } finally {
    input.dispose();
  }
}
