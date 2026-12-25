import { expect, test } from 'vitest';
import { attachment, videoAddress, videoName } from '../../lib/moodle/videoFile';

const HOST = 'https://colmanstreaming.openapp.co.il';

test('only an https MP4 on the video server is accepted', () => {
  expect(videoAddress(`${HOST}/a/שיעור.mp4#t=5`)).toBe(
    `${HOST}/a/%D7%A9%D7%99%D7%A2%D7%95%D7%A8.mp4`,
  );
  expect(videoAddress(`${HOST}/a.MP4?x=1`)).toBe(`${HOST}/a.MP4?x=1`);
  for (const bad of [
    '',
    undefined,
    'blob:https://colmanstreaming.openapp.co.il/1',
    'http://colmanstreaming.openapp.co.il/a.mp4',
    'https://evil.test/a.mp4',
    'https://colmanstreaming.openapp.co.il.evil.test/a.mp4',
    'https://colmanstreaming.openapp.co.il:8443/a.mp4',
    `${HOST}/a.m3u8`,
    `${HOST}/a.php?f=a.mp4`,
  ])
    expect(videoAddress(bad), String(bad)).toBeUndefined();
});

test('the file name loses what a name cannot hold, and the header encodes it', () => {
  expect(videoName(['מבוא: א/ב "1"?', '2026-12-22', 'מסך משותף'])).toBe(
    'מבוא א ב 1 - 2026-12-22 - מסך משותף.mp4',
  );
  expect(videoName(['..\u202eקורס', undefined])).toBe('קורס.mp4');
  expect(videoName([''])).toBe('video.mp4');
  expect([...videoName(['א'.repeat(300)])]).toHaveLength(154);
  expect(attachment("a (1)'.mp4")).toBe("attachment; filename*=UTF-8''a%20%281%29%27.mp4");
});
