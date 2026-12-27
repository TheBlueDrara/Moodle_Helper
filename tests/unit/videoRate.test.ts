import { expect, test } from 'vitest';
import {
  corrected,
  megabytes,
  minutesLeft,
  partsOf,
  pieces,
  plan,
} from '../../lib/moodle/videoRate';

const lesson = { seconds: 9300, bytes: 442_000_000, audioRate: 63_000, fps: 25 };

test('the rate aims well under the limit', () => {
  expect(plan(lesson)).toEqual({ bitrate: 78_935, frameRate: 5 });
  // Shorter: more bits, and 10 frames a second.
  expect(plan({ ...lesson, seconds: 4440, bytes: 231_000_000 })).toEqual({
    bitrate: 234_297,
    frameRate: 10,
  });
  // A small source keeps its own rate and its own frame rate.
  expect(plan({ seconds: 100, bytes: 5_000_000, audioRate: 64_000, fps: 8 })).toEqual({
    bitrate: 336_000,
    frameRate: undefined,
  });
});

test('a long lesson is split into the fewest equal parts that fit', () => {
  // 165 MB hold 40 kbps of picture with 60 kbps of sound for 13,200 seconds.
  expect(partsOf({ seconds: 13_200, audioRate: 60_000 })).toBe(1);
  expect(partsOf({ seconds: 13_201, audioRate: 60_000 })).toBe(2);
  expect(partsOf({ seconds: 26_401, audioRate: 60_000 })).toBe(3);
  expect(partsOf({ seconds: 33_000, audioRate: 0 })).toBe(1);
  expect(partsOf({ seconds: 33_001, audioRate: 0 })).toBe(2);
  expect(partsOf({ seconds: 0, audioRate: 0 })).toBe(1);
});

test('there is always a rate, never under the floor', () => {
  // Too long for one file, and a source whose own picture is under the floor.
  expect(plan({ ...lesson, seconds: 14_000, bytes: 900_000_000 }).bitrate).toBe(40_000);
  expect(plan({ seconds: 1000, bytes: 10_000_000, audioRate: 60_000, fps: 25 })).toEqual({
    bitrate: 40_000,
    frameRate: 5,
  });
});

test('the correction only lowers the rate, and not under the floor', () => {
  // Quiet pieces came out small: a livelier part must not get more.
  expect(corrected(100_000, 100_000, 60_000)).toBe(100_000);
  expect(corrected(100_000, 100_000, 125_000)).toBe(80_000);
  expect(corrected(50_000, 50_000, 500_000)).toBe(40_000);
  // The whole came out too big at a rate that was already lowered.
  expect(corrected(72_000, 83_000, 96_000)).toBe(62_250);
});

test('the trial pieces, fewer for a short video', () => {
  expect(pieces(1000)).toEqual([
    [200, 220],
    [500, 520],
    [800, 820],
  ]);
  expect(pieces(60)).toEqual([[30, 50]]);
  expect(pieces(12)).toEqual([[0, 12]]);
});

test('sizes are whole decimal MB, rounded up, and time left whole minutes', () => {
  expect(megabytes(200_000_000)).toBe(200);
  expect(megabytes(200_000_001)).toBe(201);
  expect([20, 50, 100, 360].map(minutesLeft)).toEqual([0, 1, 2, 6]);
});
