/** Small MP4 files for the video tests, made in the test browser with mediabunny. */
import type { Page } from '@playwright/test';
import { join } from 'node:path';

const LIBRARY = join(
  import.meta.dirname,
  '../../node_modules/mediabunny/dist/bundles/mediabunny.min.cjs',
);

type Bunny = typeof import('mediabunny');

// Newer than the TypeScript library here.
declare global {
  interface Uint8Array {
    toBase64(): string;
  }
  interface Uint8ArrayConstructor {
    fromBase64(base64: string): Uint8Array<ArrayBuffer>;
  }
}

/**
 * Noisy H.264 and, unless `silent`, AAC. The test browser has no AAC encoder, so the sound is ready
 * made silent frames, each with its own number at the end: a copy can be told from a new encoding.
 */
export async function makeVideo(
  page: Page,
  options: {
    seconds: number;
    width?: number;
    height?: number;
    bitrate?: number;
    silent?: boolean;
    /** Seconds of one picture, and of one sound packet. Long ones make hours of video small. */
    frame?: number;
    sound?: number;
  },
) {
  await page.addScriptTag({ path: LIBRARY });
  const made = await page.evaluate(async (given) => {
    const { seconds, width = 640, height = 360, bitrate = 600_000, silent } = given;
    const { frame = 1 / 25, sound: packet = 1024 / 48_000 } = given;
    const m = (window as unknown as { Mediabunny: Bunny }).Mediabunny;
    const output = new m.Output({
      format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new m.BufferTarget(),
    });
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext('2d')!;
    const video = new m.CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(video, { frameRate: 1 / frame });
    const audio = new m.EncodedAudioPacketSource('aac');
    if (!silent) output.addAudioTrack(audio);
    await output.start();
    for (let i = 0; i < seconds / frame; i++) {
      for (let j = 0; j < 40; j++) {
        pen.fillStyle = `hsl(${Math.random() * 360} 80% 50%)`;
        pen.fillRect(Math.random() * width, Math.random() * height, width / 6, height / 6);
      }
      await video.add(i * frame, frame);
    }
    for (let i = 0; !silent && i * packet < seconds; i++) {
      const data = new Uint8Array([0, 0xc8, 0, 0x80, 0x23, 0x80, i >> 16, i >> 8, i, 0]);
      await audio.add(new m.EncodedPacket(data, 'key', i * packet, packet), {
        decoderConfig: {
          codec: 'mp4a.40.2',
          sampleRate: 48_000,
          numberOfChannels: 1,
          description: new Uint8Array([0x11, 0x88]),
        },
      });
    }
    await output.finalize();
    return new Uint8Array(output.target.buffer!).toBase64();
  }, options);
  return Buffer.from(made, 'base64');
}

/** What is in a file: its length, its tracks, and every packet of sound as it is. */
export async function readVideo(page: Page, file: Buffer) {
  await page.addScriptTag({ path: LIBRARY });
  return page.evaluate(async (base64) => {
    const m = (window as unknown as { Mediabunny: Bunny }).Mediabunny;
    const input = new m.Input({
      source: new m.BufferSource(Uint8Array.fromBase64(base64)),
      formats: m.ALL_FORMATS,
    });
    const audio = await input.getPrimaryAudioTrack();
    const video = await input.getPrimaryVideoTrack();
    const packets: string[] = [];
    /** When the first sounds and pictures play. */
    const soundAt: number[] = [];
    const pictureAt: number[] = [];
    if (audio) {
      for await (const p of new m.EncodedPacketSink(audio).packets()) {
        packets.push(p.data.toBase64());
        if (soundAt.length < 3) soundAt.push(p.timestamp);
      }
    }
    if (video) {
      for await (const p of new m.EncodedPacketSink(video).packets()) {
        if (pictureAt.push(p.timestamp) === 3) break;
      }
    }
    return {
      seconds: await input.computeDuration(),
      video: video && {
        width: await video.getDisplayWidth(),
        fps: (await video.computePacketStats()).averagePacketRate,
      },
      audio: packets,
      soundAt,
      pictureAt,
    };
  }, file.toString('base64'));
}

/** The same video, made bigger than `bytes` by a box that players skip. */
export function padded(file: Buffer, bytes: number) {
  const box = Buffer.alloc(bytes - file.length);
  box.writeUInt32BE(box.length, 0);
  box.write('free', 4);
  return Buffer.concat([file, box]);
}
