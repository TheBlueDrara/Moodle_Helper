import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'wxt/browser';
import { assignment, COURSE_CODE, startMoodle } from './mockMoodle';
import { startYedion } from './mockYedion';
import { sheet } from '../fixtures/xlsx';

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

async function openTab(page: Page, tab: 'next' | 'new' | 'courses' | 'tests') {
  await page.locator(`.tabs a[href="#${tab}"]`).click();
  await expect(page.locator(`#panel-${tab}`)).toBeVisible();
}

/** Opens every course row, once all the mock's courses are listed. */
async function openCourses(page: Page) {
  await expect(page.locator('.course-list details')).toHaveCount(9);
  for (const summary of await page.locator('.course-list summary').all()) await summary.click();
}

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

    await openTab(dashboard, 'courses');
    await expect(dashboard.locator('.course-info .label.bad')).toHaveCount(1);
    await openCourses(dashboard);
    await expect(dashboard.locator('tbody tr')).toHaveCount(4);
    // Open work comes first in its course.
    const openCourse = dashboard
      .locator('.course-list details')
      .filter({ has: dashboard.locator('tbody .label.warn') });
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
    await openTab(dashboard, 'tests');
    await expect(dashboard.locator('.grade-posts > ul a')).toBeVisible();
    await expect(dashboard.locator('.grade-posts > ul a')).toHaveAttribute(
      'href',
      `${moodle.url}/mod/forum/discuss.php?d=7354`,
    );
    await expect(dashboard.locator('.grade-posts > ul li')).toContainText('ציון מבחן אמצע');
    await openTab(dashboard, 'courses');
    await expect(dashboard.locator('tbody .label.bad')).toHaveCount(1);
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
        name: `2027 א כלים מתמטיים בניהול א' כהן דנה ${i + 1}`,
        activities: [],
      }));
      const checked = { id: 899, name: 'קורס שנבדק', activities: [], gradePosts: [] };
      await chrome.storage.local.set({ tracker: { ...tracker, courses: [...long, checked] } });
    });
    await extension.context.clearCookies();
    await dashboard.reload();
    await openTab(dashboard, 'tests');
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
    await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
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
    await unconnected.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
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
      language === 'he' ? 'ואז ללחוץ כאן שוב' : 'Then press here again',
    );
    expect(yedion.posts).toHaveLength(2);
    await shoot(dashboard, info, `tests-not-found-${language}`);

    // The second test has no grade yet, so its score can be worked out from a sheet.
    const before = yedion.requests.length;
    await dashboard.reload();
    const test2 = section.locator('tbody tr').nth(1);
    const openForm = test2.locator('.calc button');
    await openForm.click();
    const form = section.locator('.score-form form');
    const number = form.locator('input[inputmode]');
    await expect(number).toBeFocused();
    const invented = sheet([
      ['Student Answers for the Test 900002_01022027'],
      ['שאלון', 'Qst 1', 'Qst 2', 'Qst 3', 'Qst 4', 'Qst 5', 'Correct'],
      [72, '1', '2', '3', '4', '5', 3],
    ]);
    await number.fill('999');
    await form.locator('input[type=file]').setInputFiles({
      name: 'answers.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(invented),
    });
    const submit = form.locator('button.primary');
    const shootAll = async (name: string) => {
      for (const [width, suffix] of [
        [1100, ''],
        [400, '-400'],
      ] as const) {
        await dashboard.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(dashboard)).toBe(true);
        await shoot(dashboard, info, `${name}-${language}${suffix}`);
      }
      await dashboard.setViewportSize({ width: 1100, height: 700 });
    };
    await shootAll('score-form');
    await submit.click();
    await expect(number).toBeFocused();
    await expect(number).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByRole('alert')).not.toBeEmpty();
    await shootAll('score-error');
    await number.fill('072');
    await submit.click();
    const result = test2.locator('.calc');
    await expect(result).toContainText('3 / 5');
    await expect(result.locator('.label')).toContainText('60');
    await expect(result.locator('.label')).toBeFocused();
    await dashboard.reload();
    await expect(result).toContainText('3 / 5');
    await expect(result.locator('.label')).toContainText('60');
    await expect(section.getByRole('cell')).toHaveCount(10);
    await shootAll('score-result');
    expect(yedion.requests).toHaveLength(before);

    await section.locator('button.danger').click();
    await expect
      .poll(() => extension.worker.evaluate(() => chrome.storage.local.get(['tests', 'scores'])))
      .toEqual({});
    yedion.close();
  });
}

for (const language of ['en', 'he']) {
  test(`what's new, ${language}`, async ({ moodle }, info) => {
    const extension = await start(info.outputPath('profile'), language);
    await login(extension.context, moodle.url);
    await configure(extension, moodle.url);
    const dashboard = await extension.context.newPage();
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#new`);
    const card = dashboard.locator('section.whats-new');
    const rows = card.locator(':scope > ul > li');
    const button = card.locator(':scope > button');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().getByRole('link')).toHaveAttribute(
      'href',
      `${moodle.url}/mod/forum/discuss.php?d=7354`,
    );
    await expect(rows.nth(1)).toContainText('סיכום הרצאה 1');
    const shootBoth = async (name: string) => {
      for (const [width, suffix] of [
        [1100, ''],
        [400, '-400'],
      ] as const) {
        await dashboard.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(dashboard)).toBe(true);
        await shoot(dashboard, info, `${name}-${language}${suffix}`);
      }
      await dashboard.setViewportSize({ width: 1100, height: 700 });
    };

    await button.click();
    await expect(rows).toHaveCount(0);
    await expect(card.getByRole('status')).not.toBeEmpty();
    await shootBoth('new-seen');
    await button.click();
    await expect(rows).toHaveCount(2);
    await button.click();
    await expect(rows).toHaveCount(0);
    await dashboard.reload();
    await expect(dashboard.getByRole('button', { name: /Refresh|רענון/ })).toBeEnabled();
    await expect(rows).toHaveCount(0);
    await expect(button).toHaveCount(0);

    // A long list: more files, a moved deadline and a grade that was not there before.
    moodle.state.files = Array.from({ length: 12 }, (_, i) => `סיכום הרצאה ${i + 1}`);
    moodle.state.changedAt = Math.floor(Date.now() / 1000) + 3600;
    await extension.worker.evaluate(async () => {
      const { seen } = (await chrome.storage.local.get('seen')) as {
        seen: { courses: Record<string, { baseline: Record<string, object> }> };
      };
      seen.courses['101']!.baseline['501'] = { due: Date.parse('2027-01-01T10:00:00Z') };
      await chrome.storage.local.set({ seen });
    });
    await dashboard.reload();
    await expect(card.locator('li .label.warn')).toHaveCount(1);
    await expect(card.locator('li .label.ok')).toHaveCount(1);
    await expect(rows).toHaveCount(5);
    await expect(card.locator('details li')).toHaveCount(10);
    await shootBoth('new-full');
  });
}

for (const language of ['en', 'he']) {
  test(`what's next, ${language}`, async ({ moodle }, info) => {
    const he = language === 'he';
    const yedion = await startYedion();
    const extension = await start(info.outputPath('profile'), language, [], yedion.port);
    const { context } = extension;
    await login(context, moodle.url);
    await configure(extension, moodle.url);
    const url = `chrome-extension://${extension.id}/dashboard.html`;
    const dashboard = await context.newPage();
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    const card = dashboard.locator('section.next');
    const shootBoth = async (page: Page, name: string) => {
      for (const [width, suffix] of [
        [1100, ''],
        [400, '-400'],
      ] as const) {
        await page.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(page)).toBe(true);
        await shoot(page, info, `${name}-${language}${suffix}`);
      }
      await page.setViewportSize({ width: 1100, height: 700 });
    };

    // The e2e build has the access built in, so this page only pretends it is missing.
    const unconnected = await context.newPage();
    await unconnected.addInitScript(() => {
      const contains = chrome.permissions.contains.bind(chrome.permissions);
      chrome.permissions.contains = (async (p: { origins?: string[] }) =>
        !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
    });
    await unconnected.goto(url);
    await expect(unconnected.locator('section.next a[href="#tests"]')).toBeVisible();
    await expect(unconnected.locator('section.next h3')).toHaveCount(2);
    await shootBoth(unconnected, 'next-unconnected');
    await unconnected.close();

    for (const path of ['home', 'exams']) {
      const site = await context.newPage();
      await site.goto(`https://wwwi.colman.ac.il/yedion/${path}`);
      await expect
        .poll(() =>
          extension.worker.evaluate(async () =>
            Object.keys(await chrome.storage.local.get(['lessons', 'exams'])),
          ),
        )
        .toContain(path === 'home' ? 'lessons' : 'exams');
      await site.close();
    }
    await dashboard.goto(url);
    await dashboard.bringToFront();
    await expect(card).toContainText("מבוא לדוגמאות גב' פלונית");
    await expect(card).toContainText('305ב בניין ב');
    await expect(card).toContainText(he ? 'מחר' : 'tomorrow');
    await expect(card).toContainText('טרם נקבע');
    await expect(card).not.toContainText('101');
    await expect(card.locator('a[href$="discuss.php?d=7356"]')).toContainText('מרתון לדוגמה');
    await expect(card.locator('a[href$="/my/"]').first()).toBeVisible(); // a task
    await shootBoth(dashboard, 'next-filled');

    // Names as long as the real ones, with both lists open.
    const before = await extension.worker.evaluate(async () => {
      const saved = await chrome.storage.local.get(['lessons', 'exams']);
      const day = 86_400_000;
      const start = Date.now() + day;
      const room = '305ב בניין ב ראשון לציון';
      const course = "כלים לדוגמה בניהול א'";
      const lesson = { title: `תר' ${course} גב' פלונית אלמונית כהן`, room };
      const exam = { course, type: 'שעור ותרגיל - בחינה בקמפוס', timed: true, room: 'טרם נקבע' };
      const make = <T>(n: number, item: (i: number) => T) => ({
        items: Array.from({ length: n }, (_, i) => item(i)),
        readAt: Date.now(),
      });
      await chrome.storage.local.set({
        lessons: make(8, (i) => {
          const at = start + i * day;
          return { ...lesson, start: at, end: at + 5_400_000 };
        }),
        exams: make(13, (i) => ({ ...exam, start: start + i * day, sitting: i < 7 ? '1' : '2' })),
      });
      return saved;
    });
    await expect(card.locator('details')).toHaveCount(2);
    await card.locator('details').evaluateAll((all) => {
      for (const details of all) (details as HTMLDetailsElement).open = true;
    });
    await shootBoth(dashboard, 'next-long');
    await extension.worker.evaluate((saved) => chrome.storage.local.set(saved), before);

    // Old lessons, an unreadable exams page and a task refresh that fails.
    await extension.worker.evaluate(async () => {
      const { lessons, exams } = (await chrome.storage.local.get(['lessons', 'exams'])) as Record<
        string,
        object
      >;
      await chrome.storage.local.set({
        lessons: { ...lessons, readAt: Date.now() - 10 * 86_400_000 },
        exams: { ...exams, unreadable: true },
      });
    });
    await context.clearCookies();
    await dashboard.reload();
    // Old lessons, unreadable exams, failed tasks and the mock's one unchecked course.
    await expect(card.locator('.notice')).toHaveCount(4);
    await expect(card).toContainText(he ? 'לא ניתן היה לעדכן את המטלות' : 'Could not update tasks');
    await shootBoth(dashboard, 'next-old');
    yedion.close();
  });
}

for (const language of ['en', 'he']) {
  test(`grade calculator and exam reminder hint, ${language}`, async ({ moodle }, info) => {
    const he = language === 'he';
    const extension = await start(info.outputPath('profile'), language);
    await login(extension.context, moodle.url);
    await configure(extension, moodle.url);
    const dashboard = await extension.context.newPage();
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
    const card = dashboard.locator('section.needed');
    const shootBoth = async (name: string) => {
      for (const [width, suffix] of [
        [1100, ''],
        [400, '-400'],
      ] as const) {
        await dashboard.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(dashboard)).toBe(true);
        await shoot(dashboard, info, `${name}-${language}${suffix}`);
      }
      await dashboard.setViewportSize({ width: 1100, height: 700 });
    };

    await card.locator('summary').click();
    const grade = card.getByLabel(he ? 'ציון' : 'Grade', { exact: true });
    const weight = card.getByLabel(he ? 'משקל (%)' : 'Weight (%)');
    await card.getByRole('button', { name: he ? 'הוספת מרכיב' : 'Add a part' }).click();
    await expect(grade.nth(1)).toBeFocused();
    await grade.nth(0).fill('80');
    await weight.nth(0).fill('20');
    await grade.nth(1).fill('90');
    await weight.nth(1).fill('20');
    await card.getByLabel(he ? 'ציון רצוי בקורס' : 'Target course grade').fill('77');
    await grade.nth(1).press('Enter');
    await expect(card.getByRole('status')).toContainText('71.7');
    await expect(card.getByRole('status')).toContainText('60%');
    await shootBoth('calc');

    await weight.nth(1).fill('80');
    await expect(card.getByRole('status')).toBeEmpty();
    await card.getByRole('button', { name: he ? 'חישוב' : 'Calculate' }).click();
    await expect(card.getByRole('alert')).not.toBeEmpty();
    await expect(weight.nth(1)).toBeFocused();
    await shootBoth('calc-weights');

    const options = await openPage(extension, 'options');
    await expect(options.getByRole('checkbox').first()).toHaveAccessibleDescription(
      he ? /מועדי המבחנים/ : /Exam dates update/,
    );
    await shoot(options, info, `options-reminders-${language}`);
  });
}

for (const language of ['en', 'he']) {
  test(`ask for a session, ${language}`, async ({ moodle }, info) => {
    const he = language === 'he';
    moodle.state.longName =
      'Introduction to Advanced Illustrative Methods in Organisational Decision Making 2027';
    const yedion = await startYedion();
    const extension = await start(info.outputPath('profile'), language, [], yedion.port);
    const { context } = extension;
    await login(context, moodle.url);
    await configure(extension, moodle.url);
    const url = `chrome-extension://${extension.id}/dashboard.html#courses`;
    const button = he ? 'בקשת שעת קבלה' : 'Ask for a session';
    const shootBoth = async (page: Page, name: string) => {
      for (const [width, suffix] of [
        [1100, ''],
        [400, '-400'],
      ] as const) {
        await page.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(page)).toBe(true);
        await shoot(page, info, `${name}-${language}${suffix}`);
      }
      await page.setViewportSize({ width: 1100, height: 700 });
    };

    // The e2e build has the access built in, so this page only pretends it is missing.
    const unconnected = await context.newPage();
    await unconnected.addInitScript(() => {
      const contains = chrome.permissions.contains.bind(chrome.permissions);
      chrome.permissions.contains = (async (p: { origins?: string[] }) =>
        !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
    });
    await unconnected.goto(url);
    await openCourses(unconnected);
    await unconnected
      .getByRole('button', { name: `${button}: ` })
      .first()
      .click();
    await expect(unconnected.locator('.ask button.primary')).toBeVisible();
    await shootBoth(unconnected, 'ask-connect');
    await unconnected.close();

    const dashboard = await context.newPage();
    await dashboard.setViewportSize({ width: 1100, height: 700 });
    await dashboard.goto(url);
    await dashboard.bringToFront();
    await openCourses(dashboard);
    const ask = dashboard.locator('.course-head button').first();
    await expect(ask).toBeVisible();
    await expect(dashboard.getByText(moodle.state.longName).first()).toBeVisible();
    // The message to the lecturer has the name without year and semester.
    const name = (await dashboard.locator('.course-head > :first-child').first().innerText())
      .trim()
      .replace(/^2027 א /, '');

    /** Presses the button and returns the college's page that opens. */
    const open = async () => {
      await dashboard.bringToFront();
      const opened = context.waitForEvent('page');
      await ask.click();
      const page = await opened;
      await expect(page.getByRole('heading', { name: 'פניה למרצה' })).toBeVisible();
      return page;
    };
    const message = (page: Page) => page.locator('#editor').innerText();

    const first = await open();
    await expect(first.getByRole('status')).toContainText(he ? 'עוזר Moodle' : 'Moodle Helper');
    await expect(first.getByRole('status')).toContainText(name);
    await expect(first.getByRole('status')).not.toContainText(he ? 'כבר נפתח' : 'already opened');
    expect((await message(first)).split('\n')).toHaveLength(4);
    expect(await message(first)).toContain(`בקורס "${name}"`);
    expect(await first.locator('#R1C4').inputValue()).toContain('<br>');
    await expect(dashboard.locator('.ask')).toBeVisible();
    await expect(dashboard.locator('.ask-date')).toHaveCount(1);
    await expect(ask).toBeFocused();
    await shootBoth(dashboard, 'ask-opened');
    expect(yedion.contacts).toEqual([
      { WhatToDo: 'SendMailToTeacher', CourseCode: expect.stringMatching(`^${COURSE_CODE}-`) },
    ]);

    // The text was used up: the same form again gets nothing, and no note.
    await first.reload();
    await first.waitForTimeout(1000);
    await expect(first.getByRole('status')).toHaveCount(0);
    expect(await message(first)).toBe('');
    await first.close();

    const second = await open();
    await expect(second.getByRole('status')).toContainText(he ? 'כבר נפתח' : 'already opened');
    await expect(second.getByRole('status')).toContainText(he ? 'עוזר Moodle' : 'Moodle Helper');
    await shootBoth(second, 'ask-note-filled');
    await second.close();

    yedion.form.text = 'טיוטה שלי';
    const third = await open();
    await expect(third.getByRole('status')).toContainText(he ? 'כבר יש טקסט' : 'already has text');
    expect(await message(third)).toBe('טיוטה שלי');
    await shootBoth(third, 'ask-note-not-filled');

    await third.close();

    // No button on the course page: nothing opens, and the text waits for the student's own press.
    moodle.state.noContact = true;
    await dashboard.bringToFront();
    await ask.click();
    await expect(dashboard.locator('.ask.notice a')).toHaveAttribute('href', /course\/view\.php/);
    await shootBoth(dashboard, 'ask-manual');

    expect(yedion.sent).toEqual([]);
    const stored = await extension.worker.evaluate(async () =>
      JSON.stringify([await chrome.storage.local.get(), await chrome.storage.session.get()]),
    );
    expect(stored).toContain('asked');
    expect(stored).not.toContain(COURSE_CODE);
    expect(await dashboard.content()).not.toContain(COURSE_CODE);
    yedion.close();
  });
}

/** Invented data for the tabs: 9 courses in every state, and 36 new items. */
function tabsData(baseUrl: string) {
  const now = Date.now();
  const day = 86_400_000;
  const activity = (id: number, title: string, days: number, extra: object = {}) => ({
    id,
    kind: 'assign',
    title,
    url: `${baseUrl}/mod/assign/view.php?id=${id}`,
    due: now + days * day,
    status: 'טרם הוגש',
    ...extra,
  });
  const course = (id: number, name: string, activities: object[] = [], files = 0) => ({
    id,
    name: `2027 א ${name} כהן דנה`,
    activities,
    gradePosts: id === 1 ? [{ id: 70, title: 'ציון מבחן אמצע', at: now - day }] : [],
    marathons: [],
    changes: {
      at: now,
      posts: [],
      files: Array.from({ length: files }, (_, i) => ({
        id: id * 100 + i,
        title: `קובץ לדוגמה ${i + 1}`,
        url: `${baseUrl}/mod/resource/view.php?id=${id * 100 + i}`,
      })),
    },
  });
  const known = [
    'מבוא לניהול',
    'שיווק דיגיטלי',
    'משפט עסקי',
    'Introduction to Advanced Illustrative Methods in Organisational Decision Making',
    'כלים מתמטיים לקבלת החלטות בניהול ובכלכלה למתקדמים',
    'סטטיסטיקה',
    'חשבונאות',
    'כלכלה',
    'התנהגות ארגונית',
  ];
  const courses = [
    course(1, known[0]!, [activity(11, 'מטלה 1', 3), activity(12, 'מטלה 2', 9)], 20),
    course(2, known[1]!, [activity(21, 'עבודה שעבר מועדה', -4), activity(22, 'תרגיל', 5)], 16),
    { id: 3, name: `2027 א ${known[2]} כהן דנה`, activities: [], failed: true },
    { ...course(4, known[3]!, [activity(41, 'Essay', 12)]), changesFailed: true },
    course(5, known[4]!, [activity(51, 'תרגיל 3', -9, { status: 'הוגש למתן ציון', grade: '90' })]),
    course(6, known[5]!),
    course(7, known[6]!),
    course(8, known[7]!),
    course(9, known[8]!),
  ];
  const test = (i: number, grade: string, solution: boolean) => ({
    key: `t${i}`,
    course: `90000${i} ${known[i]}`,
    name: 'מבחן אמצע',
    lecturer: 'כהן דנה',
    sitting: 'א',
    grade,
    appealBy: '',
    notebook: false,
    solution,
  });
  const item = {
    id: 11,
    kind: 'homework',
    title: 'מטלה 1',
    course: { id: 1, name: courses[0]!.name },
    at: now + 3 * day,
    durationMs: 0,
    actionable: true,
    url: `${baseUrl}/mod/assign/view.php?id=11`,
  };
  return {
    baseUrl,
    tracker: { baseUrl, fetchedAt: now, courses },
    cache: { baseUrl, items: [item], fetchedAt: now },
    tests: {
      readAt: now,
      tests: [test(0, 'טרם', false), test(1, 'טרם', false), test(2, '88', true)],
    },
    lessons: {
      readAt: now,
      items: [{ title: 'שיעור לדוגמה', room: '101', start: now + day, end: now + day + 5_400_000 }],
    },
    exams: {
      readAt: now,
      items: [
        {
          course: known[0],
          type: 'מבחן סופי',
          sitting: 'א',
          room: '',
          start: now + 12 * day,
          timed: true,
        },
      ],
    },
  };
}

for (const language of ['en', 'he']) {
  test(`dashboard tabs, ${language}`, async ({ moodle }, info) => {
    test.slow();
    const extension = await start(info.outputPath('profile'), language);
    const { context, worker } = extension;
    const set = (data: Record<string, unknown>) =>
      worker.evaluate((data) => chrome.storage.local.set(data), data);
    const data = tabsData(moodle.url);
    await set(data);
    const page = await context.newPage();
    // The worker's answers, chosen by the test: `mode` says what fails.
    await page.addInitScript(() => {
      const real = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (async (message: unknown) => {
        if (message !== 'tracker' && message !== 'refresh') return real(message);
        const saved = await chrome.storage.local.get(['mode', 'tracker', 'cache']);
        if (saved.mode === 'loggedOut') return { ok: false, error: 'NOT_LOGGED_IN' };
        if (message === 'tracker') return { ok: true, tracker: saved.tracker };
        if (saved.mode === 'tasksFail') return { ok: false, error: 'NETWORK' };
        return { ok: true, cache: saved.cache };
      }) as typeof chrome.runtime.sendMessage;
    });
    const url = `chrome-extension://${extension.id}/dashboard.html`;
    const shootAll = async (name: string, widths = [1100, 400]) => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(page)).toBe(true);
        // From the top, or the sticky tabs are drawn in the middle of the picture.
        await page.evaluate(() => scrollTo(0, 0));
        await shoot(page, info, `${name}-${language}-${width}`);
      }
      await page.setViewportSize({ width: 1100, height: 700 });
    };
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(url);
    const tabs = page.locator('.tabs a');
    const rows = page.locator('.course-list details');
    await expect(page.locator('.tabs .badge')).toHaveText('36');
    await expect(page.locator('section.next')).toBeVisible();
    await expect(page.locator('.panel:visible')).toHaveCount(1);
    await shootAll('tabs-next', [1100, 700, 400, 2300]);
    await openTab(page, 'new');
    await shootAll('tabs-new');
    await openTab(page, 'courses');
    await expect(rows).toHaveCount(9);
    await expect(page.locator('.course-list details[open]')).toHaveCount(0);
    await shootAll('tabs-courses', [1100, 700, 400, 2300]);
    await openTab(page, 'tests');
    await expect(page.locator('section.tests tbody tr').first()).toContainText('88');
    await shootAll('tabs-tests');

    await page.goBack();
    await expect(page.locator('#panel-courses')).toBeVisible();
    await expect(tabs.nth(2)).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(page.locator('#panel-courses')).toBeVisible();

    await rows.filter({ hasText: data.tracker.courses[1]!.name.slice(7, 20) }).click();
    const empty = rows.filter({ hasText: 'סטטיסטיקה' });
    await empty.locator('summary').click();
    await empty.locator('.course-head button').click();
    await expect(empty.locator('.ask')).toContainText(/.{10}/);
    await shootAll('tabs-courses-open');

    // Scrolled: the tabs stay, and keyboard focus shows on one that isn't selected.
    for (const width of [1100, 400]) {
      await page.setViewportSize({ width, height: 700 });
      await page.keyboard.press('Tab');
      await tabs.nth(3).focus();
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      expect((await page.locator('.tabs').boundingBox())!.y).toBe(0);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await page.screenshot({
          path: info.outputPath(`tabs-sticky-${language}-${width}-${colorScheme}.png`),
        });
      }
    }
    await page.setViewportSize({ width: 1100, height: 700 });

    await empty.locator('a[href="#tests"]').click();
    await expect(page.locator('#panel-tests')).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);

    // Every alert that can appear at once.
    await set({
      mode: 'tasksFail',
      lessons: { ...data.lessons, unreadable: true },
      tests: { ...data.tests, unreadable: true },
    });
    await page.goto(`${url}#new`);
    await page.reload();
    await expect(page.locator('.alerts p')).toHaveCount(4);
    await shootAll('tabs-alerts');

    await set({ mode: 'loggedOut', lessons: data.lessons, tests: data.tests });
    await page.reload();
    for (const tab of ['next', 'tests'] as const) {
      await openTab(page, tab);
      await expect(page.getByRole('alert').first()).toBeVisible();
      await shootAll(`tabs-logged-out-${tab}`);
    }
    await worker.evaluate(() => chrome.storage.local.remove(['tracker', 'cache']));
    await page.reload();
    await openTab(page, 'courses');
    await expect(page.locator('.course-list p')).toBeVisible();
    await shootAll('tabs-logged-out-empty');
  });
}

for (const language of ['en', 'he']) {
  test(`search and the grade alert setting, ${language}`, async ({ moodle }, info) => {
    const he = language === 'he';
    let release!: () => void;
    moodle.state.hold = new Promise<void>((resolve) => (release = resolve));
    moodle.state.failState = 103;
    const extension = await start(info.outputPath('profile'), language);
    await login(extension.context, moodle.url);
    await configure(extension, moodle.url);
    const page = await extension.context.newPage();
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(`chrome-extension://${extension.id}/dashboard.html#courses`);
    const search = page.getByRole('search');
    const field = search.locator('input');
    const results = search.locator('ul.results li');
    const shootBoth = async (name: string) => {
      for (const width of [1100, 400]) {
        await page.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(page)).toBe(true);
        await shoot(page, info, `search-${name}-${language}-${width}`);
      }
      await page.setViewportSize({ width: 1100, height: 700 });
    };

    await expect(results).toHaveCount(0);
    await shootBoth('empty');
    await field.fill('מטלה');
    await expect(search.getByRole('status')).toContainText(he ? 'טוען' : 'Loading');
    await shootBoth('loading');
    release();
    moodle.state.hold = undefined;

    await expect(results).toHaveCount(2);
    // Locked: the course page explains why.
    await expect(results.getByRole('link', { name: 'פתרון המטלה' })).toHaveAttribute(
      'href',
      `${moodle.url}/course/view.php?id=101`,
    );
    await expect(search.locator('.notice')).toContainText(he ? 'לא נבדק' : 'Not checked');
    await shootBoth('failed');

    // Enter goes to the first result and opens nothing.
    const pages = extension.context.pages().length;
    await field.press('Enter');
    await expect(results.first().locator('a')).toBeFocused();
    expect(extension.context.pages()).toHaveLength(pages);

    // The text stays when switching tabs.
    await openTab(page, 'next');
    await openTab(page, 'courses');
    await expect(field).toHaveValue('מטלה');

    await field.fill('ציון');
    await expect(results).toHaveCount(3);
    await expect(results.first().locator('a')).toHaveAttribute(
      'href',
      'https://wwwi.colman.ac.il/yedion/login.aspx',
    );

    moodle.state.failState = 0;
    await search.getByRole('button', { name: he ? 'עדכון הרשימה' : 'Update list' }).click();
    await expect(search.locator('.notice')).toHaveCount(0);
    await field.fill('מטלה');
    await expect(results).toHaveCount(2);
    await shootBoth('results');
    await field.fill('ציון');
    await expect(results.filter({ hasText: he ? 'בתפריט של מידע-נט' : 'menu:' })).not.toHaveCount(
      0,
    );
    await shootBoth('yedion');

    moodle.state.files.push(
      'סיכום הרצאה 12 - Introduction to Object-Oriented Programming בשפת Java (גרסה מעודכנת 2027).pdf',
    );
    await search.getByRole('button', { name: he ? 'עדכון הרשימה' : 'Update list' }).click();
    await field.fill('Object');
    await expect(results).toHaveCount(1);
    await shootBoth('long');
    await field.fill('qqqq');
    await expect(search.getByRole('status')).toContainText(he ? 'לא נמצאו' : 'No results');
    await shootBoth('none');

    await extension.context.clearCookies();
    await field.fill('מטלה');
    await search.getByRole('button', { name: he ? 'עדכון הרשימה' : 'Update list' }).click();
    await expect(search.getByRole('alert')).toBeVisible();
    await expect(results).toHaveCount(2);
    await shootBoth('logged-out');

    const options = await openPage(extension, 'options');
    const boxes = options.getByRole('checkbox');
    await expect(boxes).toHaveCount(2);
    await expect(boxes.nth(1)).toBeChecked();
    for (const width of [1100, 400]) {
      await options.setViewportSize({ width, height: 700 });
      expect(await fitsWidth(options)).toBe(true);
      await shoot(options, info, `settings-alerts-${language}-${width}`);
    }
  });
}

for (const language of ['en', 'he']) {
  test(`calendar file, ${language}`, async ({ moodle }, info) => {
    test.slow();
    const he = language === 'he';
    const yedion = await startYedion();
    const extension = await start(info.outputPath('profile'), language, [], yedion.port);
    const { context, worker } = extension;
    await login(context, moodle.url);
    await configure(extension, moodle.url);
    for (const path of ['home', 'exams']) {
      const site = await context.newPage();
      await site.goto(`https://wwwi.colman.ac.il/yedion/${path}`);
      await expect
        .poll(() =>
          worker.evaluate(async () =>
            Object.keys(await chrome.storage.local.get(['lessons', 'exams'])),
          ),
        )
        .toContain(path === 'home' ? 'lessons' : 'exams');
      await site.close();
    }
    const url = `chrome-extension://${extension.id}/dashboard.html`;
    const page = await context.newPage();
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(url);
    await page.bringToFront();
    const card = page.locator('section.calendar');
    const summary = card.locator('summary');
    const save = card.locator('button.primary');
    const name = he ? 'הורדת קובץ ליומן' : 'Download calendar file';
    const noExams = he ? 'בקובץ לא יהיו מבחנים.' : 'The file will have no exams.';
    const rows = (of: Page, group: 'tasks' | 'exams') =>
      of.locator(`section.calendar ul[aria-labelledby="cal-${group}"] li`);
    const shootBoth = async (of: Page, shot: string) => {
      for (const width of [1100, 400]) {
        await of.setViewportSize({ width, height: 700 });
        expect(await fitsWidth(of)).toBe(true);
        await of.evaluate(() => scrollTo(0, 0));
        await shoot(of, info, `calendar-${shot}-${language}-${width}`);
      }
      await of.setViewportSize({ width: 1100, height: 700 });
    };
    /** Downloads, and returns the file's name and text with the folded lines joined. */
    const download = async (of: Page) => {
      const started = of.waitForEvent('download');
      await of.locator('section.calendar button.primary').click();
      const file = await started;
      const text = readFileSync(await file.path(), 'utf8').replace(/\r\n /g, '');
      return { file: file.suggestedFilename(), text };
    };

    await expect(card.locator('details')).not.toHaveAttribute('open');
    await expect(page.locator('section.next')).toContainText('305ב בניין ב');
    await shootBoth(page, 'closed');

    // A timed exam with a room, one without, and a date only.
    await worker.evaluate(async () => {
      const { exams } = (await chrome.storage.local.get('exams')) as {
        exams: { items: object[] };
      };
      const start = Date.now() + 5 * 86_400_000;
      const lab = {
        course: '900003 מעבדה לדוגמה',
        type: 'מבחן אמצע',
        sitting: 'א',
        room: '204',
        start,
        timed: true,
      };
      await chrome.storage.local.set({ exams: { ...exams, items: [...exams.items, lab] } });
    });
    await summary.click();
    await expect(rows(page, 'exams')).toHaveCount(3);
    await expect(save).toBeEnabled();
    const homework = await rows(page, 'tasks').count();
    expect(homework).toBeGreaterThan(1);
    await expect(save).toHaveText(`${name} (${homework + 3})`);
    // The parts of a title follow the page: a text check can't see them run backwards.
    await expect(rows(page, 'exams').first().locator('.cal-title')).toHaveCSS(
      'direction',
      he ? 'rtl' : 'ltr',
    );
    const title = await rows(page, 'tasks').first().locator('.cal-title').innerText();
    const kept = await rows(page, 'tasks').nth(1).locator('.cal-title').innerText();
    await rows(page, 'tasks').first().locator('input').uncheck();
    await expect(save).toHaveText(`${name} (${homework + 2})`);
    const all = card.getByRole('checkbox', {
      name: he ? 'בחירת הכול: מטלות' : 'Select all: Homework',
    });
    await expect(all).toBeChecked({ indeterminate: true });
    await shootBoth(page, 'open');

    const first = await download(page);
    expect(first.file).toMatch(/^moodle-calendar-\d{4}-\d{2}-\d{2}\.ics$/);
    expect(first.text).not.toContain(`SUMMARY:${title}\r\n`);
    expect(first.text).toContain(`SUMMARY:${kept}\r\n`);
    expect(first.text.match(/BEGIN:VEVENT/g)).toHaveLength(homework + 2);
    expect(first.text).toContain('LOCATION:204');
    expect(first.text.match(/DTEND;VALUE=DATE:/g)).toHaveLength(1);
    expect(first.text.match(/DTEND/g)).toHaveLength(1);
    await info.attach('calendar.ics', { body: first.text, contentType: 'text/calendar' });
    await expect(card.getByRole('status')).toContainText(he ? 'ההורדה התחילה' : 'Download started');
    await expect(save).toBeFocused();
    await shootBoth(page, 'downloaded');

    // Keyboard: from the summary to the first checkbox.
    await summary.focus();
    await page.keyboard.press('Tab');
    await expect(all).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(card.getByRole('status')).toBeEmpty();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({
        path: info.outputPath(`calendar-focus-${language}-${colorScheme}.png`),
      });
    }

    // The e2e build has the access built in, so this page only pretends it is missing.
    const unconnected = await context.newPage();
    await unconnected.addInitScript(() => {
      const contains = chrome.permissions.contains.bind(chrome.permissions);
      chrome.permissions.contains = (async (p: { origins?: string[] }) =>
        !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
    });
    await unconnected.goto(url);
    await unconnected.locator('section.calendar summary').click();
    await expect(unconnected.locator('section.calendar')).toContainText(noExams);
    await expect(unconnected.locator('section.calendar button.primary')).toBeEnabled();
    await shootBoth(unconnected, 'unconnected');
    const without = await download(unconnected);
    expect(without.text).toContain('UID:moodle-');
    expect(without.text).not.toContain('UID:exam-');
    await unconnected.close();

    // 13 exams and long names.
    await worker.evaluate(async () => {
      const start = Date.now() + 86_400_000;
      const exam = {
        course: "900004 כלים מתמטיים לקבלת החלטות בניהול ובכלכלה למתקדמים א'",
        type: 'שעור ותרגיל - בחינה בקמפוס',
        room: '305ב בניין ב ראשון לציון',
        timed: true,
      };
      await chrome.storage.local.set({
        exams: {
          readAt: Date.now(),
          items: Array.from({ length: 13 }, (_, i) => ({
            ...exam,
            start: start + i * 86_400_000,
            sitting: i < 7 ? 'א' : 'ב',
          })),
        },
      });
    });
    await page.reload();
    await summary.click();
    await expect(rows(page, 'exams')).toHaveCount(13);
    await shootBoth(page, 'long');

    // A failed homework update and an unreadable exams page, with the saved rows.
    await worker.evaluate(async () => {
      const { exams } = (await chrome.storage.local.get('exams')) as { exams: object };
      await chrome.storage.local.set({ exams: { ...exams, unreadable: true } });
    });
    await context.clearCookies();
    await page.reload();
    await summary.click();
    await expect(card.locator('.notice')).toHaveCount(2);
    await expect(rows(page, 'exams')).toHaveCount(13);
    await expect(rows(page, 'tasks')).toHaveCount(homework);
    await shootBoth(page, 'old');

    // Nothing at all.
    await worker.evaluate(() =>
      chrome.storage.local.set({ exams: { items: [], readAt: Date.now() } }),
    );
    moodle.state.events = [];
    await login(context, moodle.url);
    await page.reload();
    await summary.click();
    await expect(card).toContainText(
      he ? 'בקובץ לא יהיו מטלות.' : 'The file will have no homework.',
    );
    await expect(card).toContainText(noExams);
    await expect(save).toHaveCount(0);
    await shootBoth(page, 'nothing');
    yedion.close();
  });
}
