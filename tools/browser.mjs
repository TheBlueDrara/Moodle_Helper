// Opens a Chromium window with the built extension, for checking the real sites.
// The user logs in there. The login stays in PROFILE, outside the project.
// Run: node tools/browser.mjs [Chromium flags]
// WSL does not show windows that open on a screen left of the main one. With such a 1440 px wide
// screen, --window-position=1540,60 puts the window on the main screen.
// Close the window to stop. Port 9333 is reachable only from this computer.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const PROFILE = join(homedir(), '.local/share/moodle-helper-browser');
const EXTENSION = resolve(import.meta.dirname, '../.output/chrome-mv3');
const DOWNLOADS = resolve(import.meta.dirname, '../private/downloads');
mkdirSync(PROFILE, { recursive: true, mode: 0o700 });
mkdirSync(DOWNLOADS, { recursive: true });

const context = await chromium.launchPersistentContext(PROFILE, {
  channel: 'chromium',
  headless: false,
  viewport: null,
  downloadsPath: DOWNLOADS,
  args: [
    `--disable-extensions-except=${EXTENSION}`,
    `--load-extension=${EXTENSION}`,
    '--remote-debugging-port=9333',
    ...process.argv.slice(2),
  ],
});
const page = context.pages()[0] ?? (await context.newPage());
await page.goto('https://moodle.colman.ac.il/').catch((e) => console.log(e.message.split('\n')[0]));
console.log('ready');
await new Promise((done) => context.on('close', done));
