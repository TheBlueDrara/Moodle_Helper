import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'wxt/browser';
import { assignment, startMoodle } from './mockMoodle';
import { startYedion } from './mockYedion';

// For the code that runs inside the extension's worker.
declare const chrome: typeof Browser;

const EXTENSION = join(import.meta.dirname, '../../.output/chrome-mv3-e2e');

async function launch(
  profile: string,
  language = 'en',
  extraArgs: string[] = [],
  // Port 1 answers nothing: no test can ever reach the real מידע-נט.
  yedionPort = 1,
) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    // Playwright turns the popup blocker off by default; users have it on.
    ignoreDefaultArgs: ['--disable-popup-blocking'],
    viewport: { width: 376, height: 600 },
    env: { ...process.env, LANGUAGE: language } as Record<string, string>,
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      `--host-resolver-rules=MAP moodle.test 127.0.0.1, MAP wwwi.colman.ac.il 127.0.0.1:${yedionPort}`,
      // A proxy would do its own name lookups.
      '--no-proxy-server',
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
    expect(moodle.state.postReads, 'requests for discuss.php').toBe(0);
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

/** For the UX review: the page in both themes. */
async function shoot(page: Page, info: TestInfo, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: info.outputPath(`${name}-${colorScheme}.png`), fullPage: true });
  }
}

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** An overdue and a today item on top, for the screenshots. */
async function shootUrgent(
  page: Page,
  info: TestInfo,
  state: { events: ReturnType<typeof assignment>[] },
  language: string,
) {
  const overdue = { ...assignment(9001, -5), action: { actionable: true } };
  const today = { ...assignment(9002, 0), timesort: new Date().setHours(23, 59, 59, 0) / 1000 };
  state.events = [overdue, today, ...state.events];
  await page.getByRole('button', { name: language === 'he' ? 'רענון' : 'Refresh' }).click();
  await expect(page.locator('section.overdue li')).toHaveCount(1);
  await expect(page.locator('section.today li')).toHaveCount(1);
  await shoot(page, info, `popup-urgent-${language}`);
}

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
  await shoot(popup, info, 'popup-en');
  await shootUrgent(popup, info, moodle.state, 'en');
  await options.reload();
  await expect(options.getByRole('status')).toContainText('access allowed');
  await shoot(options, info, 'options-en');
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
  await shoot(popup, info, 'popup-he');
  await shootUrgent(popup, info, moodle.state, 'he');
  const options = await openPage(extension, 'options');
  await expect(options.getByRole('status')).toContainText(moodle.url);
  await shoot(options, info, 'options-he');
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
  await shoot(popup, info, 'popup-logged-out');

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
    // Open work comes first in its course.
    const openCourse = dashboard
      .locator('section')
      .filter({ has: dashboard.locator('.label.warn') });
    await expect(openCourse.locator('tbody tr').first().locator('.label')).toHaveText(
      language === 'he' ? 'טרם הוגש' : 'Not submitted',
    );
    const row = dashboard.locator('tbody tr').filter({ hasText: '95.00 / 100.00' }).first();
    await expect(row).toContainText('2027'); // due date
    await expect(row.locator('.label')).toHaveText(language === 'he' ? 'יש ציון' : 'Graded');
    await expect(row.locator('.label')).toHaveAttribute('title', 'הוגש למתן ציון');
    await expect(dashboard.locator('html')).toHaveAttribute(
      'dir',
      language === 'he' ? 'rtl' : 'ltr',
    );
    await expect(dashboard.locator('.grade-posts > ul a')).toHaveAttribute(
      'href',
      `${moodle.url}/mod/forum/discuss.php?d=7354`,
    );
    await expect(dashboard.locator('.grade-posts > ul li')).toContainText('ציון מבחן אמצע');
    await expect(dashboard.locator('.label.bad')).toHaveCount(1);
    await dashboard.setViewportSize({ width: 376, height: 600 });
    expect(await fitsWidth(dashboard)).toBe(true);
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    expect(await fitsWidth(dashboard)).toBe(true);
    await shoot(dashboard, info, `dashboard-${language}`);
    await dashboard.setViewportSize({ width: 400, height: 700 });
    expect(await fitsWidth(dashboard)).toBe(true);
    // Stacked rows must still be a table to screen readers.
    await expect(dashboard.getByRole('row')).toHaveCount(4);
    await expect(dashboard.getByRole('cell')).toHaveCount(16);
    await shoot(dashboard, info, `dashboard-${language}-400`);

    // Many long course names, none but one checked. Reloaded logged out, so the saved data stays.
    await extension.worker.evaluate(async () => {
      const { tracker } = (await chrome.storage.local.get('tracker')) as {
        tracker: { courses: object[] };
      };
      const long = Array.from({ length: 8 }, (_, i) => ({
        id: 800 + i,
        name: `2027 א כלים מתמטיים בניהול א' לוי רון ${i + 1}`,
        activities: [],
      }));
      const checked = { id: 899, name: 'קורס שנבדק', activities: [], gradePosts: [] };
      await chrome.storage.local.set({ tracker: { ...tracker, courses: [...long, checked] } });
    });
    await extension.context.clearCookies();
    await dashboard.reload();
    await expect(dashboard.locator('.grade-posts .notice li a')).toHaveCount(8);
    for (const [width, suffix] of [
      [1100, ''],
      [400, '-400'],
    ] as const) {
      await dashboard.setViewportSize({ width, height: 700 });
      expect(await fitsWidth(dashboard)).toBe(true);
      await shoot(dashboard, info, `dashboard-long-${language}${suffix}`);
    }
  });
}

for (const language of ['en', 'he']) {
  test(`tests from מידע-נט, ${language}`, async ({ moodle }, info) => {
    const yedion = await startYedion();
    const extension = await start(info.outputPath('profile'), language, [], yedion.port);
    const { context } = extension;
    await login(context, moodle.url);
    await configure(extension, moodle.url);
    const dashboard = await context.newPage();
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html`);
    const section = dashboard.locator('section.tests');
    await expect(section.getByRole('link')).toHaveAttribute(
      'href',
      'https://wwwi.colman.ac.il/yedion/login.aspx',
    );

    // Proof that the popup blocker is on, so the new tab below means something.
    const probe = await context.newPage();
    await probe.goto(`${yedion.url}?probe`);
    await expect(probe).toHaveTitle('blocked');
    await probe.close();

    // The e2e build has the access built in, so this page only pretends it is missing.
    const unconnected = await context.newPage();
    await unconnected.addInitScript(() => {
      const contains = chrome.permissions.contains.bind(chrome.permissions);
      chrome.permissions.contains = (async (p: { origins?: string[] }) =>
        !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
    });
    await unconnected.setViewportSize({ width: 1100, height: 700 });
    await unconnected.goto(`chrome-extension://${extension.id}/dashboard.html`);
    await expect(unconnected.locator('section.tests button.primary')).toBeVisible();
    await shoot(unconnected, info, `tests-unconnected-${language}`);
    await unconnected.close();

    const site = await context.newPage();
    await site.goto(yedion.url);
    await expect(section.locator('tbody tr')).toHaveCount(2);
    expect(await fitsWidth(dashboard)).toBe(true);
    await dashboard.bringToFront();
    await shoot(dashboard, info, `tests-${language}`);
    await dashboard.setViewportSize({ width: 400, height: 700 });
    expect(await fitsWidth(dashboard)).toBe(true);
    await expect(section.getByRole('cell')).toHaveCount(10);
    await shoot(dashboard, info, `tests-${language}-400`);
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    expect(yedion.posts).toEqual([]);

    const [notebook, solution] = [section.locator('td.files button').first(), 'button >> nth=1'];
    const opened = context.waitForEvent('page');
    await notebook.click();
    await expect(await opened).toHaveTitle('notebook');
    expect(yedion.posts).toEqual(['notebook1']);

    const download = site.waitForEvent('download');
    await dashboard.bringToFront();
    await section.locator('td.files').first().locator(solution).click();
    expect((await download).suggestedFilename()).toBe('solution.pdf');
    expect(yedion.posts).toEqual(['notebook1', 'solution1']);
    // A file that loads in the same tab switches to it.
    const active = () =>
      extension.worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
    await expect.poll(active).toBe(yedion.url);

    await site.close();
    await dashboard.bringToFront();
    await notebook.click();
    await expect(section.getByRole('status')).toContainText(
      language === 'he' ? 'ואז ללחוץ שוב' : 'then press again',
    );
    expect(yedion.posts).toHaveLength(2);
    await shoot(dashboard, info, `tests-not-found-${language}`);
    yedion.close();
  });
}
