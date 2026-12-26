import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const FILES = [
  'components/base.css',
  ...['dashboard', 'popup', 'options', 'sidepanel'].map((n) => `entrypoints/${n}/style.css`),
];

// Lengths that are part of an alignment, not a step of the scale.
const ALLOWED = [
  'calc(var(--s1) - 1px)', // a mark with a frame is as tall as one without
  'calc(var(--s5) + 6px)', // a block with a 1px frame starts where the ones with a 7px edge do
  'calc(var(--s4) + 21px)', // under a card's name: the arrow and its margins
  'calc(20px + var(--s3))', // under the words of a tick box: the box and the gap
];

const offScale = (css: string) =>
  [
    ...css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .matchAll(
        /(?<![\w-])(font(?:-size)?|(?:margin|padding)(?:-[a-z-]+)?|(?:row-|column-)?gap)\s*:\s*([^;{}]+)/g,
      ),
  ]
    .filter(([, property, value]) => {
      const rest = ALLOWED.reduce((v, a) => v.replaceAll(a, ''), value!.trim());
      return property!.startsWith('font')
        ? !/^(inherit|var\(--fs-(s|m|l|xl)\))$/.test(rest)
        : /[1-9]\d*(\.\d+)?(px|r?em)\b|0?\.\d*[1-9]\d*(px|r?em)\b/.test(rest);
    })
    .map(([all]) => all);

test('the check finds what is off the scale', () => {
  expect(offScale('a { gap: 4px; margin-block: -0.35rem; font: 600 13px x; }')).toHaveLength(3);
  expect(offScale('a { gap: 0 var(--s3); min-block-size: 32px; font: inherit; }')).toEqual([]);
});

test.each(FILES)('%s: text sizes and spacings come from the scale', (file) => {
  expect(offScale(readFileSync(file, 'utf8'))).toEqual([]);
});

// Dark mode is chosen in the settings: a media query would follow the computer instead.
test('no colour rule follows the computer past the choice', () => {
  for (const dir of ['components', 'entrypoints'])
    for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (/\.(css|tsx?|html)$/.test(file))
        expect(readFileSync(`${dir}/${file}`, 'utf8'), file).not.toContain('prefers-color-scheme');
    }
});
