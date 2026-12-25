/**
 * The smaller copy and the sound, with mediabunny. Only for the script that is injected into the
 * video tab: no page of the extension may import this.
 */
import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  canEncodeVideo,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  UrlSource,
  type ConversionOptions,
} from 'mediabunny';
import { corrected, pieces, plan, type Note, type Start } from './videoRate';

type Result = Exclude<Note, { type: 'progress' }> | Uint8Array<ArrayBuffer>;

/**
 * The finished file, or why there is none. `stop` cancels: the reading ends and the promise rejects.
 * The sound is always copied as it is, never encoded again.
 */
export async function convert(
  { kind, url, limit }: Start,
  progress: (done: number) => void,
  stop: AbortSignal,
): Promise<Result> {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  let running: Conversion | undefined;
  stop.addEventListener('abort', () => {
    void running?.cancel();
    input.dispose();
  });

  async function run(
    options: Omit<ConversionOptions, 'input' | 'output'>,
    onProgress: (done: number) => void = progress,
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
    const first = plan({
      seconds,
      bytes,
      audioRate,
      fps: (await video.computePacketStats(100)).averagePacketRate,
    });
    if (!first) return { type: 'tooLong' };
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
    for (const [start, end] of pieces(seconds)) {
      const piece = await run(
        {
          tracks: 'primary',
          video: options(first.bitrate),
          audio: { discard: true },
          trim: { start, end },
        },
        // Alive, but nothing of the whole is done yet.
        () => progress(0),
      );
      if (!piece) return { type: 'unsupported' };
      const made = new Input({ source: new BufferSource(piece), formats: ALL_FORMATS });
      const length = await made.computeDuration();
      trialBits += piece.byteLength * 8;
      trialSeconds += length;
      made.dispose();
    }
    const bitrate = corrected(first.bitrate, first.bitrate, trialBits / trialSeconds);
    const small = await run({ tracks: 'primary', video: options(bitrate) });
    if (!small) return { type: 'unsupported' };
    if (small.byteLength <= limit) return small;
    // The pieces were quieter than the lesson. Once more, by what the whole really came out at.
    const got = (small.byteLength * 8) / seconds - audioRate;
    const lower = corrected(bitrate, first.bitrate, got);
    if (lower === bitrate) return small;
    return (await run({ tracks: 'primary', video: options(lower) })) ?? small;
  } finally {
    input.dispose();
  }
}
