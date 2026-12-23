import { expect, test } from 'vitest';
import { neededGrade } from '../../lib/needed';

const part = (grade: number, weight: number) => ({ grade, weight });

test.each([
  ['weights reach 100', [part(90, 60), part(90, 40)], 60, 0, { kind: 'weights' }],
  ['weights above 100', [part(90, 60), part(90, 60)], 60, 0, { kind: 'weights' }],
  [
    'weights of 100 with floating point noise',
    [part(1, 33.3), part(1, 33.3), part(1, 33.4)],
    60,
    0,
    { kind: 'weights' },
  ],
  [
    'out of reach',
    [part(61.25, 40)],
    100,
    0,
    { kind: 'impossible', highest: 84.5, examWeight: 60 },
  ],
  // 24.55 + 60 = 84.55
  [
    'highest rounds down',
    [part(61.375, 40)],
    90,
    0,
    { kind: 'impossible', highest: 84.5, examWeight: 60 },
  ],
  ['minimum decides', [part(90, 40)], 60, 56, { kind: 'minimum', grade: 56, examWeight: 60 }],
  ['reached', [part(100, 60)], 56, 0, { kind: 'reached', examWeight: 40 }],
  ['reached, well below 0', [part(100, 90)], 56, 0, { kind: 'reached', examWeight: 10 }],
  ['needed', [part(80, 40)], 75.5, 0, { kind: 'needed', grade: 72.5, examWeight: 60 }],
  ['exactly 100', [part(50, 40)], 80, 0, { kind: 'needed', grade: 100, examWeight: 60 }],
  ['just above 100', [part(50, 40)], 80.01, 0, { kind: 'impossible', highest: 80, examWeight: 60 }],
  ['just below 100', [part(50, 40)], 79.99, 0, { kind: 'needed', grade: 100, examWeight: 60 }],
  ['exactly 0', [part(100, 50)], 50, 0, { kind: 'reached', examWeight: 50 }],
  ['just above 0', [part(100, 50)], 50.01, 0, { kind: 'needed', grade: 0.1, examWeight: 50 }],
  ['just below 0', [part(100, 50)], 49.99, 0, { kind: 'reached', examWeight: 50 }],
  // 0.1 and 0.2 of the grade: 30.000000000000004 in binary.
  [
    'noise does not round up',
    [part(0.1, 10), part(0.2, 10)],
    24.03,
    0,
    { kind: 'needed', grade: 30, examWeight: 80 },
  ],
  [
    'minimum equal to needed',
    [part(80, 40)],
    75.5,
    72.5,
    { kind: 'needed', grade: 72.5, examWeight: 60 },
  ],
  [
    'exam weight is shown without noise',
    [part(100, 33.3), part(100, 33.3)],
    60,
    0,
    { kind: 'reached', examWeight: 33.4 },
  ],
] as const)('%s', (_, parts, target, minimum, expected) => {
  expect(neededGrade([...parts], target, minimum)).toEqual(expected);
});
