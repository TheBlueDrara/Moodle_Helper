import { existsSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GUIDES, guideKey } from '../../lib/guides';
import messages from '../../public/_locales/he/messages.json';

const has = (key: string) => key in messages;
const pictures = GUIDES.flatMap((g) =>
  g.steps.flatMap((step, i) => [
    `${g.slug}-${i + 1}.png`,
    ...(step.demo ? [`${g.slug}-${i + 1}.gif`] : []),
  ]),
);

test('every guide has its texts and alt texts', () => {
  const needed = GUIDES.flatMap((g) => {
    const key = guideKey(g.slug);
    return [
      g.group,
      `${key}_t`,
      `${key}_d`,
      ...(g.intro ? [`${key}_i`] : []),
      ...g.steps.flatMap((step, i) => [
        `${key}_${i + 1}`,
        `${key}_${i + 1}a`,
        ...(step.note ? [`${key}_${i + 1}n`] : []),
        ...(step.link ? [`${key}_${i + 1}b`] : []),
      ]),
    ];
  });
  expect(needed.filter((key) => !has(key))).toEqual([]);
  // And none is left over.
  expect(Object.keys(messages).filter((k) => k.startsWith('g_') && !needed.includes(k))).toEqual(
    [],
  );
});

test('every guide has its pictures, and no picture is unused', () => {
  expect(pictures.filter((file) => !existsSync(`public/help/${file}`))).toEqual([]);
  expect(readdirSync('public/help').filter((file) => !pictures.includes(file))).toEqual([]);
});

test('drawings say so in their alt text', () => {
  for (const g of GUIDES) {
    g.steps.forEach((step, i) => {
      const alt = (messages as Record<string, { message: string }>)[
        `${guideKey(g.slug)}_${i + 1}a`
      ]!.message;
      expect(alt.startsWith('איור:'), alt).toBe(!!step.drawing);
    });
  }
});
