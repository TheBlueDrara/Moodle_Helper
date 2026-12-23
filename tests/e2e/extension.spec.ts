import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'wxt/browser';
import { assignment, startMoodle } from './mockMoodle';

// For the code that runs inside the extension's worker.
declare const chrome: typeof Browser;

const EXTENSION = join(import.meta.dirname, '../../.output/chrome-mv3-e2e');

async function launch(profile: string, language = 'en', extraArgs: string[] = []) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 376, height: 600 },
    env: { ...process.env, LANGUAGE: language } as Record<string, string>,
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      '--host-resolver-rules=MAP moodle.test 127.0.0.1',
      '--ignore-certificate-errors',
      ...extraArgs,
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return { context, worker, id: new URL(worker.url()).host };
}
type Extension = Awaited<ReturnType<typeof launch>>;

const test = base.extend<{ moodle: Awaited<ReturnType<typeof startMoodle>> }>({
  // Playwright requires this empty pattern.
  // eslint-disable-next-line no-empty-pattern
  moodle: async ({}, use) => {
    const moodle = await startMoodle();
    await use(moodle);
    moodle.close();
  },
});

// Closed after every test, even a failed one.
const open: BrowserContext[] = [];
test.afterEach(() => Promise.all(open.splice(0).map((c) => c.close())));

async function start(...args: Parameters<typeof launch>) {
  const firstRun = !existsSync(args[0]);
  const extension = await launch(...args);
  open.push(extension.context);
  // On install the settings page opens by itself, and Chrome may put it in any blank tab. Wait for
  // it, so it can't take over a tab the test is using.
  if (firstRun) {
    await expect
      .poll(() => extension.context.pages().some((p) => p.url().endsWith('/options.html')))
      .toBe(true);
  }
  return extension;
}

async function login(context: BrowserContext, url: string) {
  const page = await context.newPage();
  await page.goto(`${url}/login`);
  await page.close();
}

async function openPage({ context, id }: Extension, name: 'popup' | 'options'): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/${name}.html`);
  return page;
}

const configure = ({ worker }: Extension, baseUrl: string) =>
  worker.evaluate((baseUrl) => chrome.storage.local.set({ baseUrl }), baseUrl);

const badge = ({ worker }: Extension) => worker.evaluate(() => chrome.action.getBadgeText({}));

test('first run: settings, login, then the homework report', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const options = await openPage(extension, 'options');
  await expect(options.getByLabel('Moodle address')).toHaveValue('https://moodle.colman.ac.il');
  await options.getByLabel('Moodle address').fill('http://moodle.test');
  await options.getByRole('button', { name: 'Save' }).click();
  await expect(options.getByRole('status')).toContainText('must start with https');
  await options.getByLabel('Moodle address').fill(`${moodle.url}/my/`);
  await options.getByRole('button', { name: 'Save' }).click();
  await expect(options.getByRole('status')).toContainText(`access allowed: ${moodle.url}`);

  const popup = await openPage(extension, 'popup');
  await expect(popup.getByRole('alert')).toContainText('Log in to Moodle');
  await expect(popup.getByRole('link', { name: 'Open Moodle' })).toHaveAttribute(
    'href',
    `${moodle.url}/my/`,
  );

  await login(extension.context, moodle.url);
  await popup.getByRole('button', { name: 'Refresh' }).click();
  await expect(popup.getByRole('heading', { name: 'Next 7 days' })).toBeVisible();
  await expect(popup.getByRole('alert')).toHaveCount(0);
  await expect(popup.locator('section.week li')).toContainText(['in 6 days']);
  await expect(popup.locator('section.later li')).toContainText(['in 38 days']);
  await expect(popup.getByText('Overdue, submissions closed (2)')).toBeVisible();
  await expect(popup.getByRole('link', { name: 'Notifications 2' })).toBeVisible();
  await popup.getByText('My courses (9)').click();
  await expect(popup.locator('.courses li')).toHaveCount(9);
  await popup.screenshot({ path: info.outputPath('popup-en.png'), fullPage: true });
});

test('Hebrew popup is right to left', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'), 'he');
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.getByRole('heading', { name: '7 הימים הקרובים' })).toBeVisible();
  await expect(popup.locator('html')).toHaveAttribute('dir', 'rtl');
  const width = await popup.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(376);
  await popup.screenshot({ path: info.outputPath('popup-he.png'), fullPage: true });
  const options = await openPage(extension, 'options');
  await options.screenshot({ path: info.outputPath('options-he.png'), fullPage: true });
});

test('session expiry keeps the list; a new login recovers', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('section.week li')).toHaveCount(1);

  await extension.context.clearCookies();
  await popup.getByRole('button', { name: 'Refresh' }).click();
  await expect(popup.getByRole('alert')).toContainText('Log in to Moodle');
  await expect(popup.locator('section.week li')).toHaveCount(1);

  moodle.state.sesskey = 'key2';
  await login(extension.context, moodle.url);
  await popup.getByRole('button', { name: 'Refresh' }).click();
  await expect(popup.getByRole('alert')).toHaveCount(0);
});

test('empty and very long lists', async ({ moodle }, info) => {
  moodle.state.events = [];
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.getByText('No open homework')).toBeVisible();

  moodle.state.events = Array.from({ length: 120 }, (_, i) => assignment(i + 1, 300 + i));
  await popup.getByRole('button', { name: 'Refresh' }).click();
  await expect(popup.locator('section.later li')).toHaveCount(120);
});

test('badge and one reminder, still right after a browser restart', async ({ moodle }, info) => {
  moodle.state.events = [assignment(1, 10), assignment(2, 60), assignment(3, 100)];
  const first = await start(info.outputPath('profile'));
  await login(first.context, moodle.url);
  await configure(first, moodle.url);
  await expect.poll(() => badge(first)).toBe('1');
  const reminded = (e: Extension) =>
    e.worker.evaluate(async () => (await chrome.storage.local.get('reminded')).reminded);
  await expect.poll(() => reminded(first)).toHaveLength(2);
  const before = await reminded(first);
  await first.context.close();

  const second = await start(info.outputPath('profile'));
  await expect.poll(() => badge(second)).toBe('1');
  expect(await reminded(second)).toEqual(before);
  const alarms = await second.worker.evaluate(() => chrome.alarms.getAll());
  expect(alarms.map((a) => a.periodInMinutes)).toEqual([30]);
});

test('works with third-party cookies blocked', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'), 'en', [
    '--test-third-party-cookie-phaseout',
  ]);
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('section.week li')).toHaveCount(1);
});

for (const language of ['en', 'he']) {
  test(`dashboard from the popup, ${language}`, async ({ moodle }, info) => {
    const extension = await start(info.outputPath('profile'), language);
    await login(extension.context, moodle.url);
    await configure(extension, moodle.url);
    const popup = await openPage(extension, 'popup');
    const opened = extension.context.waitForEvent('page');
    await popup.locator('.dashboard-link').click();
    const dashboard = await opened;

    await expect(dashboard.locator('tbody tr')).toHaveCount(4);
    const row = dashboard.locator('tbody tr').first();
    await expect(row).toContainText('2027'); // due date
    await expect(row).toContainText('הוגש למתן ציון');
    await expect(row).toContainText('95.00 / 100.00');
    await expect(dashboard.locator('html')).toHaveAttribute(
      'dir',
      language === 'he' ? 'rtl' : 'ltr',
    );
    const fits = () =>
      dashboard.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await dashboard.setViewportSize({ width: 376, height: 600 });
    expect(await fits()).toBe(true);
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    expect(await fits()).toBe(true);
    await dashboard.screenshot({
      path: info.outputPath(`dashboard-${language}.png`),
      fullPage: true,
    });
  });
}
