import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { version } from '../../package.json';
import { RELEASES } from '../../lib/releases';

test('the version being built has an entry, in both lists', () => {
  expect(RELEASES[0]!.version).toBe(version);
  const changelog = readFileSync('docs/CHANGELOG.md', 'utf8');
  for (const release of RELEASES) expect(changelog).toContain(`**${release.version}**`);
});

test('the notices name the bundled versions', () => {
  const notices = readFileSync('public/licenses.txt', 'utf8');
  for (const name of ['preact', 'zod', 'mediabunny']) {
    const bundled = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
    expect(notices).toContain(`${name} ${bundled.version}`);
  }
});
