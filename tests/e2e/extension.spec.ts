import { execFileSync } from 'node:child_process';
import { israelDate, israelDay } from '../../lib/israelTime';
import { shownName } from '../../lib/notebook/download';
import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'wxt/browser';
import {
  assignment,
  COURSE_CODE,
  HAND_CMID,
  QUESTIONS,
  fitem,
  startMoodle,
  startVideos,
  VIDEO_SIZE,
} from './mockMoodle';
import { makeVideo, padded, readVideo } from './testVideo';
import { newContact, startYedion } from './mockYedion';
import { sheet } from '../fixtures/xlsx';

// For the code that runs inside the extension's worker.
declare const chrome: typeof Browser;

const EXTENSION = join(import.meta.dirname, '../../.output/chrome-mv3-e2e');

async function launch(
  profile: string,
  // Port 1 answers nothing: no test can ever reach the real מידע-נט.
  yedionPort = 1,
  extraArgs: string[] = [],
  language = 'he',
  // As above: no test can reach the real video server.
  videoPort = 1,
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
      `--host-resolver-rules=MAP mock.colman.ac.il 127.0.0.1, MAP wwwi.colman.ac.il 127.0.0.1:${yedionPort}, MAP is.colman.ac.il 127.0.0.1:${yedionPort}, MAP colmanstreaming.openapp.co.il 127.0.0.1:${videoPort}`,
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

const TABS = ['tasks', 'tests', 'files', 'recordings', 'week', 'posts'] as const;

async function openTab(page: Page, tab: (typeof TABS)[number]) {
  await page.locator(`.tabs a[href="#${tab}"]`).click();
  await expect(page.locator(`#panel-${tab}`)).toBeVisible();
  // It opens softly: nothing is measured or pictured half way.
  await page
    .locator(`#panel-${tab}`)
    .evaluate((panel) => Promise.all(panel.getAnimations().map((a) => a.finished)));
}

const openFolds = (page: Page) =>
  page.locator('details').evaluateAll((all) => {
    for (const details of all) (details as HTMLDetailsElement).open = true;
  });

const openCards = (page: Page) =>
  page.locator('.course-card details').evaluateAll((all) => {
    for (const details of all) (details as HTMLDetailsElement).open = true;
  });

/** For the UX review: the page at these widths, in both themes, from the top. */
async function shootWidths(page: Page, info: TestInfo, name: string, widths = [1100, 400]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 700 });
    expect(await fitsWidth(page)).toBe(true);
    // Or the sticky tabs are drawn in the middle of the picture.
    await page.evaluate(() => scrollTo(0, 0));
    await shoot(page, info, `${name}-${width}`);
  }
  await page.setViewportSize({ width: 1100, height: 700 });
}

/** The e2e build has the מידע-נט access built in, so a page only pretends it is missing. */
const pretendUnconnected = (page: Page) =>
  page.addInitScript(() => {
    const contains = chrome.permissions.contains.bind(chrome.permissions);
    chrome.permissions.contains = (async (p: { origins?: string[] }) =>
      !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
  });

/** An overdue and a today item on top, for the screenshots. */
async function shootUrgent(
  page: Page,
  info: TestInfo,
  state: { events: ReturnType<typeof assignment>[] },
) {
  const overdue = { ...assignment(9001, -5), action: { actionable: true } };
  const today = { ...assignment(9002, 0), timesort: new Date().setHours(23, 59, 59, 0) / 1000 };
  state.events = [overdue, today, ...state.events];
  await page.getByRole('button', { name: 'רענון' }).click();
  await expect(page.locator('section.overdue li')).toHaveCount(1);
  await expect(page.locator('section.today li')).toHaveCount(1);
  await shoot(page, info, `popup-urgent`);
}

const badge = ({ worker }: Extension) => worker.evaluate(() => chrome.action.getBadgeText({}));

test('first run: settings, login, then the homework report', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const options = await openPage(extension, 'options');
  await expect(options.getByLabel('כתובת ה-Moodle')).toHaveValue('https://moodle.colman.ac.il');
  await options.getByLabel('כתובת ה-Moodle').fill('http://mock.colman.ac.il');
  await options.getByRole('button', { name: 'שמירה ואישור גישה' }).click();
  await expect(options.locator('#status')).toContainText('צריכה להתחיל ב-https://');
  await options.getByLabel('כתובת ה-Moodle').fill('https://moodle.example.com');
  await options.getByRole('button', { name: 'שמירה ואישור גישה' }).click();
  await expect(options.locator('#status')).toContainText('רק עם אתרי המכללה');
  await options.screenshot({ path: info.outputPath('options-not-college.png') });
  await options.getByLabel('כתובת ה-Moodle').fill(`${moodle.url}/my/`);
  await options.getByRole('button', { name: 'שמירה ואישור גישה' }).click();
  await expect(options.locator('.connected')).toContainText(`מחובר ל-${moodle.url}`);
  await expect(options.locator('.connected')).toContainText('נשמר');

  const popup = await openPage(extension, 'popup');
  await expect(popup.getByRole('alert')).toContainText('להתחבר ל-Moodle');
  await expect(popup.getByRole('link', { name: 'פתיחת Moodle והתחברות' })).toHaveAttribute(
    'href',
    `${moodle.url}/my/`,
  );

  await login(extension.context, moodle.url);
  await popup.getByRole('button', { name: 'רענון' }).click();
  await expect(popup.getByRole('heading', { name: '7 הימים הקרובים' })).toBeVisible();
  await expect(popup.getByRole('alert')).toHaveCount(0);
  await expect(popup.locator('section.week li')).toContainText(['בעוד 6 ימים']);
  await expect(popup.locator('section.later li')).toContainText(['בעוד 38 ימים']);
  await expect(popup.getByText('באיחור, ההגשה סגורה (2)')).toBeVisible();
  await expect(popup.getByRole('link', { name: 'התראות 2' })).toBeVisible();
  await popup.getByText('הקורסים שלי (9)').click();
  await expect(popup.locator('.courses li')).toHaveCount(9);
  await shoot(popup, info, 'popup');
  await shootUrgent(popup, info, moodle.state);
  await options.reload();
  await expect(options.locator('.connected')).toContainText(`מחובר ל-${moodle.url}`);
  await shoot(options, info, 'options');
});

test('an English Chrome still gets a Hebrew, right to left interface', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'), 1, [], 'en-US');
  // Proof that Chrome really is in English.
  expect(await extension.worker.evaluate(() => chrome.i18n.getUILanguage())).toBe('en-US');
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.getByRole('heading', { name: '7 הימים הקרובים' })).toBeVisible();
  await expect(popup.locator('html')).toHaveAttribute('lang', 'he');
  await expect(popup.locator('html')).toHaveAttribute('dir', 'rtl');
  const width = await popup.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(376);
  await shoot(popup, info, 'popup');
  await shootUrgent(popup, info, moodle.state);
  const options = await openPage(extension, 'options');
  await expect(options.locator('.connected')).toContainText(moodle.url);
  await shoot(options, info, 'options');
  const dashboard = await extension.context.newPage();
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html`);
  await expect(dashboard.locator('html')).toHaveAttribute('lang', 'he');
  await expect(dashboard.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(dashboard.locator('.tabs a[aria-current]')).toContainText('מטלות');
});

test('Chrome refuses to send anything to another site, from a page and from the worker', async ({
  moodle,
}, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  const page = await openPage(extension, 'options');
  /** Which rule stopped the request; undefined when none did. */
  const blocked = async (url: string) => {
    let rule: string | undefined;
    addEventListener('securitypolicyviolation', (e) => (rule = e.effectiveDirective), {
      once: true,
    });
    await fetch(url, { mode: 'no-cors' }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 100));
    return rule;
  };
  const inPage = (url: string) => page.evaluate(blocked, url);
  const inWorker = (url: string) => extension.worker.evaluate(blocked, url);
  for (const place of [inPage, inWorker]) {
    // The second is a site that the extension may open, and still may not send to.
    for (const url of ['https://example.com/', 'https://colmanstreaming.openapp.co.il/x']) {
      expect(await place(url), url).toBe('connect-src');
    }
    expect(await place(`${moodle.url}/my/`)).toBeUndefined();
  }
});

test('session expiry keeps the list; a new login recovers', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('section.week li')).toHaveCount(1);

  await extension.context.clearCookies();
  await popup.getByRole('button', { name: 'רענון' }).click();
  await expect(popup.getByRole('alert')).toContainText('להתחבר ל-Moodle');
  await expect(popup.locator('section.week li')).toHaveCount(1);
  await shoot(popup, info, 'popup-logged-out');

  moodle.state.sesskey = 'key2';
  await login(extension.context, moodle.url);
  await popup.getByRole('button', { name: 'רענון' }).click();
  await expect(popup.getByRole('alert')).toHaveCount(0);
});

test('empty and very long lists', async ({ moodle }, info) => {
  moodle.state.events = [];
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.getByText('אין מטלות פתוחות')).toBeVisible();

  moodle.state.events = Array.from({ length: 120 }, (_, i) => {
    const event = assignment(i + 1, 300 + i);
    return i < 20 ? { ...event, course: { ...(event.course as object), id: 999 } } : event;
  });
  await popup.getByRole('button', { name: 'רענון' }).click();
  await expect(popup.locator('section.later li')).toHaveCount(120);
  await popup.getByRole('combobox').selectOption('999');
  await expect(popup.locator('section.later li')).toHaveCount(20);
  await popup.getByRole('button', { name: 'הצגת כל הקורסים' }).click();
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
  const extension = await start(info.outputPath('profile'), 1, [
    '--test-third-party-cookie-phaseout',
  ]);
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('section.week li')).toHaveCount(1);
});

test(`popup states`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  const baseUrl = moodle.url;
  await configure(extension, baseUrl);
  const page = await context.newPage();
  // The worker's answers, chosen by the test.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'refresh') return real(message);
      const { mode, cache } = await chrome.storage.local.get(['mode', 'cache']);
      if (mode === 'firstLoad') return new Promise(() => {});
      return mode === 'loggedOut' ? { ok: false, error: 'NOT_LOGGED_IN' } : { ok: true, cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 360, height: 600 });

  const now = Date.now();
  const day = 86_400_000;
  const courses = [
    'שיווק דיגיטלי',
    'משפט עסקי',
    'סטטיסטיקה א',
    'Introduction to Advanced Illustrative Methods in Organisational Decision Making',
  ].map((name, i) => ({ id: i + 1, name: `2027 א ${name} כהן דנה` }));
  const item = (id: number, course: number, title: string, at: number, extra: object = {}) => ({
    id,
    kind: 'homework',
    title,
    course: courses[course - 1],
    at,
    durationMs: 0,
    actionable: true,
    url: `${baseUrl}/mod/assign/view.php?id=${id}`,
    ...extra,
  });
  const meeting = (at: number) =>
    item(9, 1, 'מפגש Zoom שבועי', at, { kind: 'meeting', durationMs: day });
  const full = [
    item(1, 1, 'מטלה 3 – ניתוח מתחרים', now - 2 * day),
    item(2, 3, 'תרגיל 6', now - 9 * day, { actionable: false }),
    item(3, 2, 'בוחן קצר', now + 3_600_000),
    item(4, 2, 'מטלה 2 – ניתוח פסק דין', now + 3 * day + 3_600_000),
    item(5, 3, 'תרגיל 7 – רווח סמך', now + 5 * day + 3_600_000),
    item(6, 1, 'בוחן 2 – Google Analytics', now + 11 * day + 3_600_000),
    meeting(now - 60_000),
  ];
  const long = item(
    7,
    4,
    'Final project proposal: a comparative analysis of decision frameworks (draft)',
    now + 2 * day,
  );
  const show = async (name: string, items?: object[], data: Record<string, unknown> = {}) => {
    await worker.evaluate(() => chrome.storage.local.remove(['cache', 'mode']));
    await worker.evaluate((data) => chrome.storage.local.set(data), {
      courseColors: { baseUrl, slots: { 1: 3, 2: 1, 3: 2, 4: 4 } },
      tests: {
        readAt: now,
        tests: courses.map((c) => ({ course: `900001 ${c.name.slice(7, -8)}` })),
      },
      ...(items && { cache: { baseUrl, items, courses, fetchedAt: now } }),
      ...data,
    });
    await page.goto(`chrome-extension://${extension.id}/popup.html`);
    await expect(page.locator('.dashboard-link')).toBeVisible();
    await openFolds(page);
    await expect(page.locator('a.item, li.item')).toHaveCount(
      items ? items.length + courses.length : 0,
    );
    expect(await fitsWidth(page)).toBe(true);
    await shoot(page, info, `popup-${name}`);
  };

  await show('full', full);
  await expect(page.locator('a.item').first()).toHaveClass('item c3');
  await expect(page.locator('.pill.bad, .pill.warn, .pill.now-on')).toHaveCount(4);
  await show('no-homework', [meeting(now + 2 * day)]);
  await show('logged-out', full, { mode: 'loggedOut' });
  await expect(page.getByRole('alert')).toBeVisible();
  await show('logged-out-nothing-saved', undefined, { mode: 'loggedOut' });
  await show('long-names', [long]);
  await show('no-colour', full, { courseColors: { baseUrl, slots: { 1: 3, 3: 2 } } });
  await show('first-load', undefined, { mode: 'firstLoad' });
  // "None" only of a fresh list that worked.
  await show('empty', []);
  await expect(page.getByText('אין מטלות פתוחות')).toBeVisible();
  await show('empty-old', [], { cache: { baseUrl, items: [], courses, fetchedAt: now - 2 * day } });
  await expect(page.getByText('רשימת המטלות לא עדכנית')).toBeVisible();
});

test(`dashboard from the popup`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  const opened = extension.context.waitForEvent('page');
  await popup.locator('.dashboard-link').click();
  const dashboard = await opened;
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await expect(dashboard.locator('html')).toHaveAttribute('dir', 'rtl');

  // Late work that Moodle no longer asks for is under its own heading, in its closed course.
  const tasks = dashboard.locator('#panel-tasks');
  const closed = tasks.locator('.part').filter({ hasText: 'מטלה שעבר מועדה' });
  await expect(closed.locator('h3')).toContainText('באיחור, ההגשה סגורה');
  await expect(tasks.locator('details[open]')).toHaveCount(0);
  // Graded work has its home in the tests tab, with the grade and the status of the old table.
  await openTab(dashboard, 'tests');
  const graded = dashboard
    .locator('#panel-tests .row')
    .filter({ hasText: '95.00 / 100.00' })
    .first();
  await expect(graded.locator('.grade')).toContainText('ציון');
  await expect(tasks.locator('.row').filter({ hasText: '95.00' })).toHaveCount(0);
  await openTab(dashboard, 'posts');
  await dashboard.locator('.chip[href="#posts/grades"]').click();
  const post = dashboard.locator('#panel-posts .row a');
  await expect(post).toHaveCount(1);
  await expect(post).toHaveAttribute('href', `${moodle.url}/mod/forum/discuss.php?d=7354`);
  await expect(post).toContainText('ציון מבחן אמצע');
  await openTab(dashboard, 'tasks');
  await openFolds(dashboard);
  await shootWidths(dashboard, info, 'tasks-mock', [1100, 400, 376]);
  // Lists stay lists to screen readers when the rows stack.
  await dashboard.setViewportSize({ width: 400, height: 700 });
  expect(await tasks.getByRole('listitem').count()).toBeGreaterThan(3);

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
    const checked = {
      id: 899,
      name: 'קורס שנבדק',
      activities: [],
      posts: [],
      changes: { at: Date.now(), files: [], posts: [] },
    };
    await chrome.storage.local.set({ tracker: { ...tracker, courses: [...long, checked] } });
  });
  await extension.context.clearCookies();
  await dashboard.reload();
  await expect(dashboard.locator('.unchecked a')).toHaveCount(8);
  await shootWidths(dashboard, info, 'tasks-long-names', [1100, 400]);
});

test(`tests from מידע-נט`, async ({ moodle }, info) => {
  // Many pictures.
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  const panel = dashboard.locator('#panel-tests');
  await expect(panel.locator('.box a')).toHaveAttribute(
    'href',
    'https://wwwi.colman.ac.il/yedion/login.aspx',
  );
  await shootWidths(dashboard, info, 'tests-never-opened', [1100]);

  // Proof that the popup blocker is on, so the new tab below means something.
  const probe = await context.newPage();
  await probe.goto(`${yedion.url}?probe`);
  await expect(probe).toHaveTitle('blocked');
  await probe.close();

  const unconnected = await context.newPage();
  await pretendUnconnected(unconnected);
  await unconnected.setViewportSize({ width: 1100, height: 700 });
  await unconnected.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  await expect(unconnected.locator('#panel-tests .box button.primary')).toBeVisible();
  // Moodle's grades stay below.
  await openCards(unconnected);
  await expect(unconnected.locator('#panel-tests .grade').first()).toBeVisible();
  await shootWidths(unconnected, info, `tests-unconnected`);
  await unconnected.close();

  const site = await context.newPage();
  await site.goto(yedion.url);
  const rows = panel.locator('.course-card .row').filter({ hasText: /מבחן (אמצע 1|סופי)/ });
  await expect(rows).toHaveCount(2);
  expect(await fitsWidth(dashboard)).toBe(true);
  await dashboard.bringToFront();
  await shootWidths(dashboard, info, `tests-yedion`);
  expect(yedion.posts).toEqual([]);

  await openCards(dashboard);
  const files = rows.first().locator('button.file');
  const [notebook, solution] = [files.nth(0), files.nth(1)];
  // Both download in the tab that shows the tests, which stays in the background.
  for (const [button, name] of [
    [notebook, 'notebook.pdf'],
    [solution, 'solution.pdf'],
  ] as const) {
    const download = site.waitForEvent('download');
    await button.click();
    expect((await download).suggestedFilename()).toBe(name);
  }
  expect(yedion.posts).toEqual(['notebook1', 'solution1']);
  const active = () =>
    extension.worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  expect(await active()).toContain('dashboard.html');
  await site.close();

  // The second test has no grade yet, so its score can be worked out from a sheet.
  const before = yedion.requests.length;
  await dashboard.reload();
  await expect(rows).toHaveCount(2);
  await openCards(dashboard);
  const test2 = rows.filter({ hasText: 'מבחן סופי' });
  await test2.locator('.score-open').click();
  const form = panel.locator('form.score-form');
  const number = form.locator('input[inputmode]');
  await expect(number).toBeFocused();
  const invented = sheet([
    ['Student Answers for the Test 900002_01022027'],
    ['שאלון', 'Qst 1', 'Qst 2', 'Qst 3', 'Qst 4', 'Qst 5', 'Correct'],
    [72, '1', '2', '3', '4', '5', 3],
  ]);
  await number.fill('999');

  // Our own Hebrew file button: the field takes focus, and the keyboard opens the picker.
  await expect(form.locator('.pick')).toContainText('לא נבחר קובץ');
  const file = form.locator('input[type=file]');
  await number.press('Tab');
  await expect(file).toBeFocused();
  await expect(form.locator('.pick .button')).toHaveCSS('outline-style', 'solid');
  // One listener, and a round trip: Chrome must be intercepting before the first key.
  let choosers = 0;
  dashboard.on('filechooser', () => choosers++);
  await dashboard.evaluate(() => 0);
  await dashboard.keyboard.press('Enter');
  await expect.poll(() => choosers).toBe(1);
  await dashboard.keyboard.press('Space');
  await expect.poll(() => choosers).toBe(2);
  await file.setInputFiles({
    name: 'answers.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(invented),
  });
  await expect(form.locator('.pick')).toContainText('answers.xlsx');
  const submit = form.locator('button.primary');
  await shootWidths(dashboard, info, 'tests-score-form');
  // Our own words, not Chrome's: the number first, then the file.
  const alert = form.getByRole('alert');
  for (const [text, chosen, message, field] of [
    ['', false, 'צריך להקליד מספר של 1 עד 4 ספרות.', number],
    ['12345x', true, 'צריך להקליד מספר של 1 עד 4 ספרות.', number],
    ['72', false, 'צריך לבחור קובץ Excel.', file],
  ] as const) {
    const kept = await file.evaluate((input: HTMLInputElement) => input.files!.length);
    expect(kept).toBe(1);
    await number.evaluate((input: HTMLInputElement, v) => (input.value = v), text);
    if (!chosen && field === file) await file.setInputFiles([]);
    await submit.click();
    await expect(alert).toHaveText(message);
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  }
  // Choosing a file clears the message, and so does typing.
  await file.setInputFiles({
    name: 'answers.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(invented),
  });
  await expect(alert).toBeEmpty();
  await number.fill('');
  await submit.click();
  await expect(alert).not.toBeEmpty();
  await number.fill('999');
  await expect(alert).toBeEmpty();
  await submit.click();
  await expect(number).toBeFocused();
  await expect(number).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByRole('alert')).not.toBeEmpty();
  await shootWidths(dashboard, info, 'tests-score-error');
  await number.fill('072');
  await submit.click();
  const result = test2.locator('.result');
  await expect(result).toContainText('3 / 5');
  await expect(result.locator('.pill')).toContainText('60');
  await expect(result.locator('.pill')).toBeFocused();
  await dashboard.reload();
  await expect(result).toContainText('3 / 5');
  await expect(result.locator('.pill')).toContainText('60');
  await shootWidths(dashboard, info, 'tests-score-result');
  expect(yedion.requests).toHaveLength(before);

  // Disconnecting is on the settings page, and deletes what was read.
  const options = await openPage(extension, 'options');
  await options.setViewportSize({ width: 1100, height: 700 });
  await shootWidths(options, info, 'settings-connected');
  const disconnect = options.locator('button.danger');
  await expect(disconnect).toHaveAccessibleDescription(/במידע-נט עצמו לא נמחק דבר/);
  await disconnect.click();
  await expect(options.getByRole('button', { name: 'ביטול' })).toBeFocused();
  await disconnect.click();
  await expect
    .poll(() => extension.worker.evaluate(() => chrome.storage.local.get(['tests', 'scores'])))
    .toEqual({});
  yedion.close();
});

test(`what's new`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const dashboard = await extension.context.newPage();
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#new`);
  const counts = dashboard.locator('.tabs .count');
  const marks = dashboard.locator('.row .new');
  const button = dashboard.locator('header .seen');
  const count = (tab: string) => dashboard.locator(`.tabs a[href="#${tab}"] .count`);
  await expect(count('posts')).toHaveText('1 חדש');
  await expect(dashboard.locator('#panel-posts .row .new')).toHaveCount(1);
  await expect(dashboard.locator('#panel-posts .row a').first()).toHaveAttribute(
    'href',
    `${moodle.url}/mod/forum/discuss.php?d=7354`,
  );
  // The new file shows before the list of files was ever loaded.
  await expect(count('files')).toHaveText('1 חדש');
  await expect(dashboard.locator('#panel-files .row')).toContainText(['סיכום הרצאה 1']);

  // Nothing moves under the mouse when the marks go.
  await openCards(dashboard);
  const places = () =>
    dashboard
      .locator('#panel-posts .row')
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.querySelector('.title')!.textContent,
          row.getBoundingClientRect().y,
        ]),
      );
  const before = await places();
  expect(before.length).toBeGreaterThan(1);
  await button.click();
  await expect(marks).toHaveCount(0);
  expect(await places()).toEqual(before);
  await expect(counts).toHaveCount(0);
  await expect(dashboard.locator('header .said')).toContainText('סומן כנצפה');
  await expect(button).toBeFocused();
  await shootWidths(dashboard, info, 'posts-seen');
  await button.click();
  await expect(count('posts')).toHaveText('1 חדש');
  await button.click();
  await expect(marks).toHaveCount(0);
  await dashboard.reload();
  await expect(dashboard.getByRole('button', { name: 'רענון' })).toBeEnabled();
  await expect(marks).toHaveCount(0);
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
  // Graded work with a moved deadline is new once, in the tests tab only.
  // (Two of the mock's courses share module 501, so it is two entries.)
  await expect(count('tests')).toHaveText('2 חדשים');
  await expect(count('tasks')).toHaveCount(0);
  await expect(count('files')).toHaveText('12 חדשים');
  // A count of two digits stays inside its tab, and the bar no higher than the offsets under it.
  const screen = dashboard.viewportSize()!;
  for (const [width, most] of [
    [320, 133],
    [400, 71],
    [780, 65],
  ] as const) {
    await dashboard.setViewportSize({ width, height: 700 });
    const bar = await dashboard.locator('.tabs').evaluate((tabs) => ({
      height: tabs.getBoundingClientRect().height,
      spill: Math.max(
        ...[...tabs.querySelectorAll('.count')].map((x) => {
          const [pill, tab] = [x, x.closest('a')!].map((e) => e.getBoundingClientRect());
          return Math.max(tab!.left - pill!.left, pill!.right - tab!.right);
        }),
      ),
    }));
    expect(bar.spill, `${width}`).toBeLessThanOrEqual(0);
    expect(bar.height, `${width}`).toBeLessThanOrEqual(most + 0.5);
    await dashboard.locator('.tabs').screenshot({ path: `test-results/tabs-${width}.png` });
  }
  await dashboard.setViewportSize(screen);
  await openTab(dashboard, 'files');
  const files = dashboard.locator('#panel-files .course-card').first();
  await expect(files.locator(':scope .recent > ul > li')).toHaveCount(5);
  await expect(files.locator('summary .new')).toHaveText('12 חדשים');
  await openFolds(dashboard);
  await shootWidths(dashboard, info, 'files-new');
});

test(`what's next`, async ({ moodle }, info) => {
  // Many pictures.
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const url = `chrome-extension://${extension.id}/dashboard.html#week`;
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  const line = dashboard.locator('.now');
  const week = dashboard.locator('#panel-week');
  const tests = dashboard.locator('#panel-tests');

  const unconnected = await context.newPage();
  await pretendUnconnected(unconnected);
  await unconnected.setViewportSize({ width: 1100, height: 700 });
  await unconnected.goto(url);
  await expect(unconnected.locator('#panel-week .box button')).toBeVisible();
  // Moodle's parts of the thin line (the next task, and the meeting with its Zoom link), and where
  // the exams will be.
  await expect(unconnected.locator('.now a')).toHaveCount(4);
  await shootWidths(unconnected, info, 'week-unconnected');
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
  await expect(week).toContainText('מבוא לדוגמאות');
  await expect(week).toContainText('305ב בניין ב');
  await expect(line).toContainText('מחר');
  await expect(line.locator('a')).toHaveCount(3);
  // No exam has a room: said once.
  await expect(tests).toContainText('עדיין לא נקבעו חדרים');
  // The past exam is gone.
  await expect(tests).not.toContainText('101');
  await expect(dashboard.locator('#panel-posts a[href$="discuss.php?d=7356"]')).toContainText(
    'מרתון לדוגמה',
  );
  await shootWidths(dashboard, info, 'week-filled', [1600, 1100, 800, 400]);

  // Names as long as the real ones, more lessons than columns, and many exam dates.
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
      lessons: make(10, (i) => {
        const at = start + i * day;
        return { ...lesson, start: at, end: at + 5_400_000 };
      }),
      // Far enough for a long "in 12 days, 16:00" in the line above.
      exams: make(13, (i) => ({
        ...exam,
        start: start + (i + 11) * day,
        sitting: i < 7 ? '1' : '2',
      })),
    });
    return saved;
  });
  await expect(week.locator('.sem section')).toHaveCount(6);
  // What does not fit in the seven days is not listed.
  await expect(week.locator('.sem section h3', { hasText: 'בהמשך' })).toHaveCount(0);
  await openFolds(dashboard);
  await shootWidths(dashboard, info, 'week-long', [1600, 1100, 800, 700, 400, 360]);
  await expect(line.locator('b')).toHaveCount(3);
  // A cut hour or room number would read as another one.
  for (const width of [1440, 1000, 992, 770, 400]) {
    await dashboard.setViewportSize({ width, height: 700 });
    const cut = await line.locator('b').evaluateAll(
      (times) =>
        times.filter((time) => {
          const card = time.closest('.tile')!.getBoundingClientRect();
          const box = time.getBoundingClientRect();
          return box.left < card.left - 1 || box.right > card.right + 1;
        }).length,
    );
    expect(cut, `times cut at ${width}`).toBe(0);
  }
  await expect(line.locator('.room')).toHaveCSS('display', 'inline-block');
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await openTab(dashboard, 'tests');
  await openFolds(dashboard);
  await shootWidths(dashboard, info, 'tests-long', [1600, 1100, 700, 400, 360]);
  // With large text too, the column titles stay right under the tabs.
  await dashboard.setViewportSize({ width: 1600, height: 500 });
  const gap = await dashboard.evaluate(() => {
    document.documentElement.style.fontSize = '24px';
    scrollTo(0, 600);
    const title = document.querySelector('#panel-tests .colhead')!.getBoundingClientRect();
    const tabs = document.querySelector('.tabs')!.getBoundingClientRect();
    document.documentElement.style.fontSize = '';
    return { scrolled: scrollY > 0, pixels: Math.round(title.top - tabs.bottom) };
  });
  expect(gap).toEqual({ scrolled: true, pixels: 0 });
  await extension.worker.evaluate((saved) => chrome.storage.local.set(saved), before);

  // The timetable goes and comes back with the dashboard open.
  await openTab(dashboard, 'week');
  const lessons = await extension.worker.evaluate(async () => {
    const saved = await chrome.storage.local.get('lessons');
    await chrome.storage.local.remove('lessons');
    return saved;
  });
  await expect(week.locator('.box')).toContainText('מערכת השעות תופיע כאן');
  await extension.worker.evaluate((saved) => chrome.storage.local.set(saved), lessons);
  await expect(week).toContainText('305ב בניין ב');
  await expect(week).not.toContainText('מערכת השעות תופיע כאן');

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
  await openTab(dashboard, 'week');
  await expect(week.locator(':scope > .notice')).toHaveCount(1);
  // Logged out, one notice says it for the tasks too.
  await expect(dashboard.getByRole('alert')).toHaveCount(1);
  await expect(dashboard.locator('.tasks-failed')).toHaveCount(0);
  await expect(dashboard.locator('.unchecked')).toBeVisible();
  await shootWidths(dashboard, info, 'week-old');
  await openTab(dashboard, 'tests');
  await expect(tests.locator(':scope > .notice')).toHaveCount(1);
  await shootWidths(dashboard, info, 'tests-old');
  yedion.close();
});

test(`grade calculator and exam reminder hint`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const dashboard = await extension.context.newPage();
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  const card = dashboard.locator('section.needed');
  await card.locator('summary').click();
  const grade = card.getByLabel('ציון', { exact: true });
  const weight = card.getByLabel('משקל (%)');
  await card.getByRole('button', { name: 'הוספת מרכיב' }).click();
  await expect(grade.nth(1)).toBeFocused();
  await grade.nth(0).fill('80');
  await weight.nth(0).fill('20');
  await grade.nth(1).fill('90');
  await weight.nth(1).fill('20');
  await card.getByLabel('ציון רצוי בקורס').fill('77');
  await grade.nth(1).press('Enter');
  await expect(card.getByRole('status')).toContainText('71.7');
  await expect(card.getByRole('status')).toContainText('60%');
  await shootWidths(dashboard, info, 'tests-calculator');

  await weight.nth(1).fill('80');
  await expect(card.getByRole('status')).toBeEmpty();
  await card.getByRole('button', { name: 'חישוב' }).click();
  await expect(card.getByRole('alert')).not.toBeEmpty();
  await expect(weight.nth(1)).toBeFocused();
  await shootWidths(dashboard, info, 'tests-calculator-weights');

  const options = await openPage(extension, 'options');
  await expect(options.getByRole('checkbox').first()).toHaveAccessibleDescription(
    /מועדי מבחנים וערעורים/,
  );
  await shoot(options, info, `options-reminders`);
  await options.getByLabel('כמה זמן לפני המועד').selectOption({ label: 'שבוע' });
  await options.reload();
  await expect(options.getByLabel('כמה זמן לפני המועד')).toHaveValue('7');
  await options.getByLabel('בדיקה אוטומטית של Moodle').selectOption({ label: 'כל שעה' });
  await expect
    .poll(() =>
      extension.worker.evaluate(async () =>
        (await chrome.alarms.getAll()).map((a) => a.periodInMinutes),
      ),
    )
    .toEqual([60]);
});

test(`ask for a session`, async ({ moodle }, info) => {
  test.setTimeout(120_000);
  moodle.state.longName =
    'Introduction to Advanced Illustrative Methods in Organisational Decision Making 2027';
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const url = `chrome-extension://${extension.id}/dashboard.html#posts/help`;
  const button = 'בקשת שעת קבלה';

  const unconnected = await context.newPage();
  await pretendUnconnected(unconnected);
  await unconnected.goto(url);
  await unconnected
    .getByRole('button', { name: `${button}: ` })
    .first()
    .click();
  await expect(unconnected.locator('.ask button.primary')).toBeVisible();
  await shootWidths(unconnected, info, 'posts-ask-connect');
  await unconnected.close();

  const openDashboard = async () => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(url);
    return page;
  };
  const other = await openDashboard();
  const dashboard = await openDashboard();
  await dashboard.bringToFront();
  const ask = dashboard.locator('.ask-button').first();
  await expect(ask).toBeVisible();
  await expect(dashboard.getByText(moodle.state.longName).first()).toBeVisible();
  // The message to the lecturer has the name without year and semester.
  const name = (await dashboard.locator('#panel-posts .course-card h2').first().innerText())
    .trim()
    .replace(/^2027 א /, '');
  const pictures = (picture: string) =>
    shootWidths(dashboard, info, `send-${picture}`, [1440, 400]);
  await pictures('buttons');

  const panel = dashboard.locator('.ask');
  const send = panel.getByRole('button', { name: 'שליחת הבקשה' });
  const cancel = panel.getByRole('button', { name: 'ביטול' });
  const box = panel.getByRole('textbox');
  const active = () =>
    worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  const stored = () =>
    worker.evaluate(async () =>
      JSON.stringify([await chrome.storage.local.get(), await chrome.storage.session.get()]),
    );

  /** Presses a button and returns the college's page that opens. */
  const open = async (which = ask) => {
    await dashboard.bringToFront();
    const opened = context.waitForEvent('page');
    await which.click();
    const page = await opened;
    await expect(page.getByRole('heading', { name: 'פניה למרצה' })).toBeVisible();
    return page;
  };
  const message = (page: Page) => page.locator('#editor').innerText();

  yedion.form.delay = 6000;
  const first = await open();
  await expect(panel).toContainText('מכינים את הטופס');
  // The dashboard is in front again.
  await expect.poll(active).toContain('dashboard.html');
  await pictures('preparing');
  yedion.form.delay = 500;
  await expect(send).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByRole('heading')).toBeFocused();
  await expect(panel).toContainText('ד"ר פלונית לדוגמה');
  await expect(panel).toContainText('student@example.com');
  await expect(panel).toContainText('050-0000000');
  await expect(box).toHaveValue(new RegExp(`בקורס "${name}"`));
  await pictures('ready');
  await expect(first.getByRole('status')).toContainText('עוזר Moodle');
  await expect(first.getByRole('status')).toContainText(name);
  await expect(first.locator('#editor > p')).toHaveCount(4);
  await shootWidths(first, info, 'ask-note-filled');
  // Only the dashboard that asked shows the form.
  await expect(other.locator('.ask')).toHaveCount(0);
  await other.close();
  expect(yedion.sent).toEqual([]);
  expect(await stored()).not.toContain('example.com');

  // "ביטול" closes the form's tab.
  await cancel.click();
  await expect.poll(() => first.isClosed()).toBe(true);
  await expect(panel).toHaveCount(0);
  await expect(ask).toBeFocused();

  // "שליחה", twice at once: one request, with the edited text.
  const second = await open();
  await expect(send).toBeVisible();
  const edited = `שלום רב,\n\n${'טקסט ערוך וארוך מאוד. '.repeat(30)}\n<b>לא תגית</b> & "מרכאות"\nתודה`;
  await box.fill(edited);
  await pictures('edited');
  expect(yedion.sent).toEqual([]);
  // Two presses before the panel is drawn again, which a slow double click never is.
  await send.evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(panel).toContainText('לחצנו על "ביצוע"');
  await expect(send).toHaveCount(0);
  await expect.poll(() => yedion.sent.length).toBe(1);
  await expect.poll(active).toContain('/yedion/');
  await expect(second.locator('p')).toHaveText('תשובת האתר');
  expect(yedion.sent[0]!.R1C4).toContain('טקסט ערוך וארוך מאוד.');
  // As typed by hand: a paragraph for each line.
  expect(yedion.sent[0]!.R1C4).toMatch(
    /^<p>שלום רב,<\/p><p>&nbsp;<\/p><p>[^<]+<\/p><p>&lt;b&gt;לא תגית&lt;\/b&gt; &amp; "מרכאות"<\/p><p>תודה<\/p>$/,
  );
  expect(await dashboard.evaluate(() => getSelection()!.toString())).toBe('');
  await expect(dashboard.locator('.ask-date')).toHaveCount(0);
  await pictures('pressed');
  // "מעבר לטופס" only switches to the tab.
  await dashboard.bringToFront();
  await panel.getByRole('button', { name: 'מעבר לטופס' }).click();
  await expect.poll(active).toContain('/yedion/');
  await second.waitForTimeout(1500);
  expect(yedion.sent).toHaveLength(1);
  const kept = await stored();
  expect(kept).toContain('askSent');
  for (const secret of [COURSE_CODE, 'פלונית', 'example.com', '050-0000000', 'טקסט ערוך']) {
    expect(kept).not.toContain(secret);
  }
  expect(await dashboard.content()).not.toContain(COURSE_CODE);
  await second.close();
  await expect(panel.getByRole('button', { name: 'מעבר לטופס' })).toHaveCount(0);

  // Anything that differs from what the panel showed: nothing is sent.
  const changes: [string, (page: Page) => Promise<unknown>][] = [
    ['lecturer', (p) => p.locator('#R1C6 option').evaluate((o) => (o.textContent = 'מרצה אחר'))],
    ['email', (p) => p.locator('#R1C3').fill('other@example.com')],
    ['phone', (p) => p.locator('#R1C1').fill('03-0000000')],
    ['text', (p) => p.locator('#editor').evaluate((e) => (e.innerHTML += '<br>עוד שורה'))],
    ['reload', (p) => p.reload().then(() => p.waitForTimeout(1000))],
    ['moved', (p) => p.goto(yedion.url.replace(/FireflyWeb.*/, 'home'))],
    ['closed', (p) => p.close()],
  ];
  for (const [change, apply] of changes) {
    const page = await open();
    await expect(send, change).toBeVisible();
    await apply(page);
    await dashboard.bringToFront();
    await send.click();
    await expect(panel, change).toContainText('לא נשלח מכאן כלום');
    await expect(dashboard.locator('.ask-date'), change).toContainText('לחצת על "שליחת הבקשה"');
    await expect(panel.getByRole('button', { name: 'מעבר לטופס' }), change).toHaveCount(
      change === 'closed' ? 0 : 1,
    );
    if (change === 'lecturer') await pictures('changed');
    if (!page.isClosed()) await page.close();
  }
  expect(yedion.sent).toHaveLength(1);

  // The user sends on the form, and then presses "שליחה" here: nothing more is sent.
  const own = await open();
  await expect(send).toBeVisible();
  await expect(own.getByRole('status')).toContainText('הבקשה הקודמת');
  await own.getByRole('button', { name: 'ביצוע' }).click();
  await expect.poll(() => yedion.sent.length).toBe(2);
  await dashboard.bringToFront();
  await send.click();
  await expect(panel).toContainText('לא נשלח מכאן כלום');
  expect(yedion.sent).toHaveLength(2);
  await own.close();

  // An empty message.
  const blank = await open();
  await box.fill(' ');
  await send.click();
  await expect(panel).toContainText('צריך לכתוב הודעה');
  await pictures('empty');
  await cancel.click();
  await expect.poll(() => blank.isClosed()).toBe(true);

  // Held at the press, to see "sending", and then a tab that gives no answer.
  const silent = await open();
  await expect(send).toBeVisible();
  await dashboard.evaluate(() => {
    const real = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = ((id: number, message: { askSend?: object }) =>
      message.askSend
        ? new Promise((_, reject) => Object.assign(window, { fail: reject }))
        : real(id, message)) as typeof chrome.tabs.sendMessage;
  });
  await send.click();
  await expect(panel).toContainText('לוחצים על "ביצוע"');
  await pictures('sending');
  await dashboard.evaluate(() => (window as unknown as { fail: () => void }).fail());
  await expect(panel).toContainText('לא ברור אם הבקשה נשלחה');
  await expect(dashboard.locator('.ask-date')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'מעבר לטופס' })).toBeVisible();
  await pictures('unclear');
  expect(yedion.sent).toHaveLength(2);
  await silent.close();
  await dashboard.reload();

  // A form that cannot be sent from here.
  for (const [picture, field, says] of [
    ['no-email', { email: '' }, 'אין כתובת אימייל'],
    ['no-lecturer', { lecturer: '' }, 'לא מופיע שם מרצה'],
  ] as const) {
    Object.assign(yedion.form, newContact(), field);
    const page = await open();
    await expect(panel).toContainText(says);
    await expect(send).toHaveCount(0);
    await pictures(picture);
    await panel.getByRole('button', { name: 'סגירה' }).click();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(page.isClosed()).toBe(false);
    await page.close();
  }

  // A box that already has text is left alone.
  Object.assign(yedion.form, newContact(), { text: 'טיוטה שלי' });
  const draft = await open();
  await expect(panel).toContainText('כבר יש טקסט');
  await expect(send).toHaveCount(0);
  expect(await message(draft)).toBe('טיוטה שלי');
  await panel.getByRole('button', { name: 'סגירה' }).click();
  await draft.close();
  Object.assign(yedion.form, newContact());

  // Not logged in: the tab comes to the front, and the message stays pending.
  yedion.state.loggedOut = true;
  await dashboard.bringToFront();
  const opened = context.waitForEvent('page');
  await ask.click();
  const site = await opened;
  await expect(panel).toContainText('צריך להתחבר בלשונית שנפתחה', { timeout: 20_000 });
  await expect.poll(active).toContain('/yedion/');
  await pictures('login');
  expect(await stored()).toContain('askPending');
  await site.close();
  yedion.state.loggedOut = false;

  // "פניה למרצה": an empty form, also with that older message pending.
  const contact = await open(dashboard.locator('.contact-button').first());
  await contact.waitForTimeout(1500);
  expect(await message(contact)).toBe('');
  await expect(contact.getByRole('status')).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  expect(await stored()).not.toContain('askPending');
  await contact.close();

  // No button on the course page: nothing opens, and the text waits for the student's own press.
  moodle.state.noContact = true;
  await dashboard.bringToFront();
  await ask.click();
  await expect(dashboard.locator('.ask.notice a')).toHaveAttribute('href', /course\/view\.php/);
  await shootWidths(dashboard, info, 'posts-ask-manual');
  await dashboard.locator('.contact-button').first().click();
  await expect(panel).toContainText('לא ניתן היה לפתוח את הטופס');
  await pictures('contact-failed');

  expect(yedion.sent).toHaveLength(2);
  expect(yedion.contacts[0]).toEqual({
    WhatToDo: 'SendMailToTeacher',
    CourseCode: expect.stringMatching(`^${COURSE_CODE}-`),
  });
  expect(await stored()).not.toContain(COURSE_CODE);
  yedion.close();
});

/** Invented data for the tabs: 9 courses in every state, with something in every tab. */
function tabsData(baseUrl: string) {
  const now = Date.now();
  const day = 86_400_000;
  const address = (module: string, id: number) => `${baseUrl}/mod/${module}/view.php?id=${id}`;
  const activity = (id: number, title: string, days: number, extra: object = {}) => ({
    id,
    kind: 'assign',
    title,
    url: address('assign', id),
    due: now + days * day,
    status: 'טרם הוגש',
    ...extra,
  });
  const done = { status: 'הוגש למתן ציון' };
  const next = new Date(now + day);
  const tomorrow = `${next.getDate()}.${next.getMonth() + 1}.${next.getFullYear()}`;
  const titles = [
    'ציון מבחן אמצע',
    'שינוי מועד השיעור',
    'הנחיות לבוחן 2',
    'תגבור לקראת המבחן',
    'מה מחכה לנו ביחידה 8',
    'שעות קבלה בשבוע הבא',
    'ברוכים הבאים לקורס',
  ];
  const posts = titles.map((title, i) => ({ id: 70 + i, title, at: now - i * day }));
  const course = (id: number, name: string, activities: object[] = [], fresh = 0) => ({
    id,
    name: `2027 א ${name} כהן דנה`,
    activities,
    posts:
      id === 1
        ? posts
        : id === 6
          ? [{ id: 600, title: `מרתון ${tomorrow}`, at: now }]
          : [{ id: id * 1000, title: titles[id % 7], at: now }],
    changes: {
      at: now,
      posts: id === 1 ? [{ id: 70, url: address('forum', 1), title: titles[0], at: now }] : [],
      files: Array.from({ length: fresh }, (_, i) => ({
        id: id * 100 + i,
        title: `קובץ לדוגמה ${i + 1}`,
        url: address('resource', id * 100 + i),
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
    course(
      1,
      known[0]!,
      [
        activity(11, 'מטלה 1', 2),
        activity(12, 'מטלה 2', 9),
        activity(13, 'מטלה שהוגשה', -3, done),
        ...[1, 2, 3, 4, 5].map((i) =>
          activity(13 + i, `תרגיל ${i}`, -20 - i, { ...done, grade: `${80 + i}`, max: '100' }),
        ),
        activity(19, 'בוחן 1', -15, { ...done, grade: '90', max: '100' }),
      ],
      7,
    ),
    course(
      2,
      known[1]!,
      [activity(21, 'עבודה שעבר מועדה', -4), activity(22, 'תרגיל', 5), activity(23, 'ישנה', -30)],
      2,
    ),
    { id: 3, name: `2027 א ${known[2]} כהן דנה`, activities: [], failed: true },
    { ...course(4, known[3]!, [activity(41, 'Essay', 12)]), changesFailed: true },
    course(5, known[4]!, [activity(51, 'תרגיל 3', -9, { ...done, grade: 'הוגש' })]),
    course(6, known[5]!),
    course(7, known[6]!),
    course(8, known[7]!),
    course(9, known[8]!),
  ];
  const test = (i: number, grade: string, more: object = {}) => ({
    key: `t${i}`,
    course: `90000${i} ${known[i]}`,
    name: 'מבחן אמצע',
    lecturer: 'כהן דנה',
    sitting: 'א',
    grade,
    appealBy: '01/03/2027',
    notebook: false,
    solution: false,
    ...more,
  });
  const item = (id: number, c: number, days: number, extra: object = {}) => ({
    id,
    kind: 'homework',
    title: id === 11 ? 'מטלה 1' : 'עבודה שעבר מועדה',
    course: { id: c, name: courses[c - 1]!.name },
    at: now + days * day,
    durationMs: 0,
    actionable: true,
    url: address('assign', id),
    ...extra,
  });
  // A lesson now, and a Zoom meeting of its course at the same time.
  // Just after midnight, half an hour ago is yesterday's column.
  const before = israelDay(now - 1_800_000) === israelDay(now) ? 1_800_000 : 1000;
  const running = { start: now - before, end: now + 3_600_000 };
  const lesson = (i: number, ahead: number) => ({
    title: known[i]!,
    room: `${100 + i}`,
    start: now + ahead * day,
    end: now + ahead * day + 5_400_000,
  });
  const exam = (i: number, days: number, extra: object = {}) => ({
    course: `90000${i} ${known[i]}`,
    type: 'מבחן סופי',
    sitting: 'א',
    room: '',
    start: now + days * day,
    timed: true,
    ...extra,
  });
  const module = (id: number, name: string, section: string) => ({
    id,
    name,
    section,
    module: 'resource',
    url: address('resource', id),
  });
  return {
    baseUrl,
    courseColors: { baseUrl, slots: Object.fromEntries(courses.map((c) => [c.id, c.id])) },
    tracker: { baseUrl, fetchedAt: now, courses },
    cache: {
      baseUrl,
      fetchedAt: now,
      items: [
        item(11, 1, 2),
        item(21, 2, -4),
        item(30, 1, 0, {
          kind: 'meeting',
          title: 'מפגש',
          at: running.start,
          durationMs: 3_600_000,
          url: address('zoom', 30),
        }),
      ],
    },
    searchIndex: {
      baseUrl,
      at: now,
      courses: [1, 2, 5, 6].map((id) => ({
        id,
        name: courses[id - 1]!.name,
        items:
          id === 6
            ? []
            : [
                module(id * 100, 'קובץ לדוגמה 1', 'יחידה 1: מבוא'),
                module(id * 100 + 50, 'מצגת פתיחה', 'יחידה 1: מבוא'),
                module(id * 100 + 51, 'דף נוסחאות (updated)', 'יחידה 2'),
              ],
      })),
    },
    tests: {
      readAt: now,
      tests: [
        test(0, '88', { notebook: true, solution: true }),
        test(1, 'טרם', { solution: true }),
        test(2, 'טרם'),
      ],
    },
    lessons: {
      readAt: now,
      items: [{ ...lesson(0, 0), ...running }, lesson(1, 1), lesson(5, 2), lesson(6, 4)],
    },
    exams: {
      readAt: now,
      items: [
        exam(0, 12),
        exam(0, 40, { sitting: 'ב' }),
        exam(1, 2, { room: '204' }),
        exam(8, 30, { course: '900009 מיומנויות לדוגמה', timed: false }),
      ],
    },
  };
}

test(`two lessons on one day stay apart in a narrow window`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const data = tabsData(moodle.url);
  // At 08:00 UTC, so both are on one day in Israel. Two days on in UTC: just after midnight in
  // Israel, one day on is still today, which has a Zoom meeting.
  const start1 = Math.floor(Date.now() / 86_400_000 + 2) * 86_400_000 + 8 * 3_600_000;
  const lesson = (hours: number) => ({
    title: 'שיעור לדוגמה',
    room: '101 בניין לדוגמה בעיר לדוגמה',
    start: start1 + hours * 3_600_000,
    end: start1 + (hours + 0.75) * 3_600_000,
  });
  await extension.worker.evaluate((data) => chrome.storage.local.set(data), {
    ...data,
    lessons: { readAt: Date.now(), items: [lesson(0), lesson(1)] },
  });
  const page = await extension.context.newPage();
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#week`);
  const day = page.locator('#panel-week .sem section').filter({ hasText: '101' });
  await expect(day.locator('li b')).toHaveCount(2);
  const [room, second] = await Promise.all([
    day.getByText('101').first().boundingBox(),
    day.locator('li b').nth(1).boundingBox(),
  ]);
  expect(second!.y).toBeGreaterThanOrEqual(room!.y + room!.height - 1);
});

test(`dashboard tabs`, async ({ moodle }, info) => {
  // Many pictures: on a busy computer more than a minute.
  test.setTimeout(120_000);
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  const set = (data: Record<string, unknown>) =>
    worker.evaluate((data) => chrome.storage.local.set(data), data);
  const data = tabsData(moodle.url);
  await set(data);
  const url = `chrome-extension://${extension.id}/dashboard.html`;
  // The worker's answers, chosen by the test: `mode` says what fails.
  const newPage = async () => {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const real = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (async (message: unknown) => {
        if (message !== 'tracker' && message !== 'refresh') return real(message);
        const saved = await chrome.storage.local.get(['mode', 'tracker', 'cache']);
        if (saved.mode === 'firstLoad') return new Promise(() => {});
        if (saved.mode === 'loggedOut') return { ok: false, error: 'NOT_LOGGED_IN' };
        if (message === 'tracker') return { ok: true, tracker: saved.tracker };
        if (saved.mode === 'tasksFail') return { ok: false, error: 'NETWORK' };
        return { ok: true, cache: saved.cache };
      }) as typeof chrome.runtime.sendMessage;
    });
    await page.setViewportSize({ width: 1100, height: 700 });
    return page;
  };
  const page = await newPage();
  await page.goto(url);
  const panels = page.locator('.panel');
  const shootTabs = async (state: string, widths?: number[], of = page) => {
    for (const tab of TABS) {
      await openTab(of, tab);
      await shootWidths(of, info, `${tab}-${state}`, widths);
    }
  };
  await expect(page.locator('.tabs .count').first()).toBeVisible();
  await expect(page.locator('.panel:visible')).toHaveCount(1);
  await expect(panels).toHaveCount(7);
  await expect(page.locator('#panel-week .pill.now-on')).toBeAttached();
  await expect(page.locator('.now')).toContainText('מתקיים עכשיו');
  // The meeting during the lesson is its link, not a second lesson.
  const first = page.locator('#panel-week .sem section').first().locator('li').first();
  await expect(first.locator('a[href*="/mod/zoom/"]')).toHaveCount(1);
  await expect(
    page.locator('#panel-week .sem li', { has: page.locator('a[href$="view.php?id=1"]') }),
  ).toHaveCount(1);
  await shootTabs('filled', [1600, 1100, 400]);

  // One colour per course, in every tab.
  const classes = () =>
    Promise.all(
      TABS.map((tab) =>
        (tab === 'week'
          ? page.locator('#panel-week .sem li').filter({ has: page.locator(`a[href$="id=1"]`) })
          : page.locator(`#panel-${tab} .course-card[data-course="1"]`)
        )
          .first()
          .getAttribute('class'),
      ),
    );
  // The recordings card does not open here: this test has no Moodle login to read them with.
  expect(await classes()).toEqual([
    ...Array(3).fill('item course-card c1'),
    'item course-card c1 flat',
    'item c1',
    'item course-card c1',
  ]);

  // Nothing overflows, with everything open.
  for (const tab of TABS) {
    await openTab(page, tab);
    await openFolds(page);
    for (const width of [1600, 1100, 700, 400, 360]) {
      await page.setViewportSize({ width, height: 700 });
      expect(await fitsWidth(page), `${tab} at ${width}`).toBe(true);
    }
    await shootWidths(page, info, `${tab}-open`, [1100, 400]);
  }

  // A topic filter keeps the focus and the scroll, and Back returns to the one before.
  await openTab(page, 'posts');
  // Low enough that even the short filtered list can scroll.
  await page.setViewportSize({ width: 1100, height: 300 });
  const chip = (topic: string) => page.locator(`.chip[href="#posts${topic}"]`);
  await chip('/general').click();
  await expect(chip('/general')).toHaveAttribute('aria-current', 'true');
  await chip('').click();
  // Scrolled only once all the posts are back, or there is nothing to scroll.
  await expect(chip('')).toHaveAttribute('aria-current', 'true');
  await page.evaluate(() => scrollTo(0, 120));
  const scrolled = await page.evaluate(() => scrollY);
  expect(scrolled).toBe(120);
  await chip('/grades').evaluate((a: HTMLAnchorElement) => a.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(chip('/grades')).toHaveAttribute('aria-current', 'true');
  await expect(chip('/grades')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  await page.goBack();
  await expect(chip('')).toHaveAttribute('aria-current', 'true');
  await page.goForward();
  await page.reload();
  await expect(chip('/grades')).toHaveAttribute('aria-current', 'true');
  await page.setViewportSize({ width: 1100, height: 700 });
  await shootWidths(page, info, 'posts-grades', [1100]);
  await chip('/help').click();
  await shootWidths(page, info, 'posts-help', [1600, 1100, 400]);

  for (const [old, tab] of [
    ['next', 'tasks'],
    ['courses', 'tasks'],
    ['new', 'posts'],
  ] as const) {
    await page.goto(`${url}#${old}`);
    await page.reload();
    await expect(page.locator(`#panel-${tab}`)).toBeVisible();
  }

  // Back and reload keep the tab.
  await openTab(page, 'files');
  await openTab(page, 'week');
  await page.goBack();
  await expect(page.locator('#panel-files')).toBeVisible();
  await page.reload();
  await expect(page.locator('#panel-files')).toBeVisible();

  // Scrolled: the tabs stay, and keyboard focus shows on one that isn't selected.
  await openTab(page, 'tasks');
  await openFolds(page);
  const tabs = page.locator('.tabs a');
  for (const width of [1100, 400]) {
    await page.setViewportSize({ width, height: 500 });
    await page.keyboard.press('Tab');
    await tabs.nth(3).focus();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    expect((await page.locator('.tabs').boundingBox())!.y).toBe(0);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({
        path: info.outputPath(`tabs-sticky-${width}-${colorScheme}.png`),
      });
    }
  }
  await page.setViewportSize({ width: 1100, height: 700 });

  // A link inside a panel moves focus to the new tab, from the top.
  await page.locator('#panel-tasks a[href="#tests/grades"]').click();
  await expect(page.locator('#panel-tests')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);

  // Every alert that can appear at once.
  await set({
    mode: 'tasksFail',
    lessons: { ...data.lessons, unreadable: true },
    tests: { ...data.tests, unreadable: true },
  });
  await page.goto(`${url}#tasks`);
  await page.reload();
  await expect(page.locator('.alerts p')).toHaveCount(2);
  await expect(page.locator('.tasks-failed')).toBeVisible();
  await shootWidths(page, info, 'tasks-alerts');
  await set({ mode: '', lessons: data.lessons, tests: data.tests });

  const unconnected = await newPage();
  await pretendUnconnected(unconnected);
  await unconnected.goto(url);
  await expect(unconnected.locator('#panel-week .box button')).toHaveCount(1);
  await shootTabs('not-connected', [1100], unconnected);
  await unconnected.close();
  await page.bringToFront();

  await set({ mode: 'loggedOut' });
  await page.reload();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.locator('#panel-tasks .row').first()).toBeAttached();
  await shootTabs('logged-out', [1100]);

  // Loading with nothing saved.
  await worker.evaluate(() => chrome.storage.local.remove(['tracker', 'cache', 'searchIndex']));
  await set({ mode: 'firstLoad' });
  await page.reload();
  await expect(page.locator('.panel .skeleton')).toHaveCount(6);
  await expect(page.locator('.count')).toHaveCount(0);
  await expect(page.locator('header .seen')).toHaveCount(0);
  await shootTabs('first-load', [1100]);

  await set({ mode: 'loggedOut' });
  await page.reload();
  await expect(page.locator('#panel-tasks')).toContainText('הקורסים יופיעו כאן');
  await shootTabs('logged-out-nothing-saved', [1100]);

  // Everything checked, and nothing anywhere.
  const empty = data.tracker.courses.map((c) => ({
    id: c.id,
    name: c.name,
    activities: [],
    posts: [],
    changes: { at: Date.now(), files: [], posts: [] },
  }));
  await set({
    mode: '',
    tracker: { ...data.tracker, courses: empty },
    cache: { ...data.cache, items: [] },
    searchIndex: {
      baseUrl: moodle.url,
      at: Date.now(),
      courses: empty.map(({ id, name }) => ({ id, name, items: [] })),
    },
    lessons: { items: [], readAt: Date.now() },
    exams: { items: [], readAt: Date.now() },
    tests: { tests: [], readAt: Date.now() },
    // Without this, "no tests or grades" may not be said.
    courseGrades: {
      items: [{ semester: 'א', course: 'x', kind: 'x', sitting: '1', grade: 'טרם', appealBy: '' }],
      readAt: Date.now(),
    },
  });
  await page.reload();
  await expect(page.locator('#panel-tasks')).toContainText('אין מטלות פתוחות');
  await expect(page.locator('#panel-posts')).toContainText('עדיין אין הודעות');
  await expect(page.locator('#panel-tests')).toContainText('עדיין אין מבחנים או ציונים');
  await expect(page.locator('#panel-files')).toContainText('לא נמצאו חומרים בקורסים');
  await expect(page.locator('#panel-week')).toContainText('לא מופיעים שיעורים');
  await shootTabs('empty', [1100]);

  // Nothing found, but one course was not checked.
  await set({
    tracker: { ...data.tracker, courses: [...empty.slice(1), { ...empty[0], posts: undefined }] },
  });
  await page.reload();
  await openTab(page, 'posts');
  await expect(page.locator('#panel-posts')).toContainText('לא נמצאו הודעות בקורסים שנבדקו');
  await shootWidths(page, info, 'posts-empty-partial', [1100]);
});

test(`the look: titles over tiles, no sideways scroll, a steady refresh button`, async ({
  moodle,
}, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  await worker.evaluate((data) => chrome.storage.local.set(data), tabsData(moodle.url));
  const page = await context.newPage();
  // Every refresh waits until the test lets it go.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      while ((window as { hold?: boolean }).hold) await new Promise((r) => setTimeout(r, 50));
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#week`);
  const week = page.locator('#panel-week');
  await expect(week.locator('.sem li').first()).toBeVisible();

  // Each lesson is inside its own day's section, under its title.
  const lined = () =>
    week.evaluate((panel) =>
      [...panel.querySelectorAll('.sem section')].flatMap((section) => {
        const title = section.querySelector('h3')!.getBoundingClientRect();
        return [...section.querySelectorAll('li')].map((card) => {
          const box = card.getBoundingClientRect();
          return box.top >= title.bottom && Math.round(Math.abs(box.left - title.left)) === 0;
        });
      }),
    );
  for (const width of [1920, 1440, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    expect(new Set(await lined()), `at ${width}`).toEqual(new Set([true]));
  }
  // An exam's date and time left are on one line when there is room.
  await openTab(page, 'tests');
  await page.setViewportSize({ width: 1440, height: 800 });
  const oneLine = await page
    .locator('#panel-tests .exam-date')
    .evaluateAll((dates) =>
      dates.map(
        (date) =>
          date.getBoundingClientRect().top <
            date.parentElement!.querySelector('.left')!.getBoundingClientRect().bottom - 4 &&
          date.parentElement!.getBoundingClientRect().height < 30,
      ),
    );
  expect(oneLine.length).toBeGreaterThan(0);
  expect(oneLine).not.toContain(false);
  await openTab(page, 'week');
  await expect(week.locator('.sem h3 .cal-today')).toHaveCount(1);

  for (const tab of TABS) {
    await openTab(page, tab);
    await openFolds(page);
    for (const width of [1440, 1000, 700, 400]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await fitsWidth(page), `${tab} at ${width}`).toBe(true);
    }
  }

  await page.setViewportSize({ width: 1920, height: 800 });
  expect((await page.locator('main').boundingBox())!.width).toBe(80 * 16);
  // The sheet starts right under the line of the tabs, also with a notice on it.
  const [tabs, sheet] = await Promise.all([
    page.locator('.tabs').boundingBox(),
    page.locator('.sheet').boundingBox(),
  ]);
  expect(Math.round(sheet!.y - tabs!.y - tabs!.height)).toBe(0);
  expect(sheet!.height).toBeGreaterThanOrEqual(0.6 * 800);

  // Narrow, the course column is narrower, and its buttons still fit on a line.
  await page.setViewportSize({ width: 800, height: 800 });
  await openTab(page, 'posts');
  await page.locator('.chip[href="#posts/help"]').click();
  const ask = (await page.locator('.ask-button').first().boundingBox())!;
  expect(ask.height, 'בקשת שעת קבלה on one line').toBeLessThan(36);
  // The course's name is in its block also far down the list.
  await openTab(page, 'tests');
  for (const name of await page.locator('#panel-tests .course-card h2').all()) {
    await name.scrollIntoViewIfNeeded();
    await expect(name).toBeInViewport({ ratio: 1 });
  }

  const button = page.locator('button.refresh');
  const headerHeight = async () => (await page.locator('header').boundingBox())!.height;
  for (const width of [1440, 400]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(button).toHaveAttribute('aria-disabled', 'false');
    const before = (await button.boundingBox())!;
    const height = await headerHeight();
    await page.evaluate(() => Object.assign(window, { hold: true }));
    await button.click();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    const loading = (await button.boundingBox())!;
    expect(loading.width).toBe(before.width);
    expect(await headerHeight(), `header while loading at ${width}`).toBe(height);
    await shoot(page, info, `refresh-ring-${width}`);
    await page.evaluate(() => Object.assign(window, { hold: false }));
    await expect(page.locator('header .said')).toHaveText('Moodle עודכן עכשיו');
    const after = (await button.boundingBox())!;
    expect([after.x, after.width]).toEqual([before.x, before.width]);
    expect(await headerHeight(), `header after at ${width}`).toBe(height);
    await shoot(page, info, `refresh-done-${width}`);
  }

  // The popup shows 600 px: the button to the dashboard is in sight, over a long list.
  await worker.evaluate(
    ({ url }) => {
      const at = Date.now() + 3 * 86_400_000;
      return chrome.storage.local.set({
        cache: {
          baseUrl: url,
          fetchedAt: Date.now(),
          items: Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            kind: 'homework',
            title: `מטלה ${i + 1}`,
            course: { id: (i % 8) + 1, name: 'קורס לדוגמה' },
            at: at + i * 3_600_000,
            durationMs: 0,
            actionable: true,
            url: `${url}/mod/assign/view.php?id=${i + 1}`,
          })),
        },
      });
    },
    { url: moodle.url },
  );
  for (const name of ['popup', 'sidepanel'] as const) {
    const small = await context.newPage();
    await small.addInitScript(() => {
      const real = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (async (message: unknown) => {
        if (message !== 'refresh') return real(message);
        return { ok: true, cache: (await chrome.storage.local.get('cache')).cache };
      }) as typeof chrome.runtime.sendMessage;
    });
    await small.setViewportSize({ width: 360, height: 600 });
    await small.goto(`chrome-extension://${extension.id}/${name}.html`);
    await expect(small.locator('section a.item').nth(29)).toBeAttached();
    const link = small.locator('.dashboard-link');
    const box = (await link.boundingBox())!;
    expect(box.y + box.height, name).toBeLessThanOrEqual(600);
    for (const colorScheme of ['light', 'dark'] as const) {
      await small.emulateMedia({ colorScheme });
      await small.screenshot({ path: info.outputPath(`${name}-long-${colorScheme}.png`) });
    }
    // Keyboard focus on a row low in the list stays above the button.
    const row = small.locator('section a.item').nth(20);
    await row.focus();
    const [focusedRow, over] = await Promise.all([row.boundingBox(), link.boundingBox()]);
    expect(focusedRow!.y + focusedRow!.height, name).toBeLessThanOrEqual(over!.y);
  }
});

test(`study pack`, async ({ moodle }, info) => {
  // Many pictures.
  test.slow();
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  const baseUrl = moodle.url;
  await configure(extension, baseUrl);
  const page = await context.newPage();
  // The saved data is the whole story: no refresh changes it.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1100, height: 700 });

  const now = Date.now();
  const courses = ['אלגברה', 'שיווק דיגיטלי'].map((name, i) => ({ id: i + 1, name }));
  const address = (id: number) => `${baseUrl}/mod/resource/view.php?id=${id}`;
  const long =
    'Introduction to Object-Oriented Programming - lecture slides and worked exercises (updated 2027).pdf';
  const file = (id: number, name = `סיכום הרצאה ${id}`) => ({
    id,
    name,
    module: 'resource',
    section: id > 8 ? 'שבוע 2' : 'שבוע 1',
    url: address(id),
  });
  const items = Array.from({ length: 16 }, (_, i) => file(i + 1));
  items[15] = file(16, long);
  const packed = (id: number, course = 1, more: object = {}) => ({
    id,
    course: courses[course - 1]!,
    name: `סיכום הרצאה ${id}`,
    url: address(id),
    added: now - 60_000 + id,
    ...more,
  });
  const show = async (
    data: { pack?: object[]; fresh?: number[]; short?: object; failed?: boolean } = {},
  ) => {
    const { pack = [], fresh = [], short, failed } = data;
    const changes = (ids: number[]) => ({
      at: now,
      posts: [],
      files: ids.map((id) => ({ id, title: `סיכום הרצאה ${id}`, url: address(id) })),
    });
    await worker.evaluate((data) => chrome.storage.local.set(data), {
      courseColors: { baseUrl, slots: { 1: 3, 2: 1 } },
      cache: { baseUrl, items: [], fetchedAt: now },
      tracker: {
        baseUrl,
        fetchedAt: now,
        courses: courses.map((c) => ({
          ...c,
          activities: [],
          posts: [],
          changes: changes(c.id === 1 ? fresh : []),
        })),
      },
      searchIndex: {
        baseUrl,
        at: now,
        courses: [
          { ...courses[0], items: short ? [file(1), file(2), file(3)] : items },
          { ...courses[1], items: [file(101)], ...(failed && { failed: true }) },
        ],
      },
      packs: { [baseUrl]: pack },
    });
    await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
    await page.reload();
    // A course with nothing lately and no pack is a card.
    await expect(page.locator('#panel-files :is(.group, .course-card)').first()).toBeVisible();
  };
  const panel = page.locator('#panel-files');
  const openFirst = async () => {
    const first = panel.locator('.course-card details').first();
    if (!(await first.evaluate((d: HTMLDetailsElement) => d.open))) {
      await first.locator('summary').click();
    }
  };
  const pictures = (name: string) => shootWidths(page, info, `pack-${name}`);
  const inFold = (name: string) => panel.locator(`.sect .star[aria-label="בערכת הלימוד: ${name}"]`);

  // The pressed star stays under the mouse: on a page too short to scroll, and on a long one.
  for (const [short, name] of [
    [{}, 'סיכום הרצאה 2'],
    [undefined, 'סיכום הרצאה 12'],
  ] as const) {
    await show({ short });
    await openFirst();
    const star = inFold(name);
    await star.scrollIntoViewIfNeeded();
    const before = (await star.boundingBox())!;
    const point = [before.x + before.width / 2, before.y + before.height / 2] as const;
    await page.mouse.click(...point);
    await expect(panel.locator('.pack .row')).toHaveCount(1);
    await expect(panel.locator('.colhead').getByText('נושא בקורס')).toBeVisible();
    await expect
      .poll(async () => Math.abs((await star.boundingBox())!.y - before.y))
      .toBeLessThan(1);
    await page.mouse.click(...point);
    await expect(panel.locator('.pack')).toHaveCount(0);
    await expect
      .poll(async () => Math.abs((await star.boundingBox())!.y - before.y))
      .toBeLessThan(1);
  }

  await show();
  await openFirst();
  await expect(panel).toContainText('לחיצה על הכוכב');
  await pictures('none');

  // It survives a reload.
  await inFold('סיכום הרצאה 3').click();
  await expect(panel.locator('.pack .row')).toHaveCount(1);
  await page.reload();
  await openFirst();
  await expect(panel.locator('.pack .row')).toHaveCount(1);

  const note = 'לקרוא שוב לפני המבחן, בעיקר את הדוגמאות. '.repeat(10).slice(0, 300);
  const three = [
    packed(3),
    packed(5, 1, { note: 'דף הנוסחאות נמצא בעמוד 4' }),
    packed(7, 1, { note }),
  ];
  await show({ pack: three });
  await openFirst();
  await pictures('three');

  await show({ pack: [packed(3), packed(14)], fresh: [11, 12, 14] });
  await openFirst();
  await pictures('new-files');

  await show({ pack: three });
  await openFirst();
  await panel.locator('.pack .acts button').nth(1).click();
  await expect(panel.locator('textarea')).toBeFocused();
  await pictures('editor');
  await panel.locator('textarea').fill('טקסט שלא נשמר');
  await page.evaluate(() => {
    chrome.storage.local.set = () => Promise.reject(new Error('full'));
  });
  await panel.locator('.pack button[type=submit]').click();
  await expect(panel.getByRole('alert')).toContainText('השמירה נכשלה');
  await pictures('editor-error');

  await show({ pack: three });
  await openFirst();
  await panel.locator('.pack .star').nth(1).click();
  await expect(panel.locator('.pack [role=group]')).toBeVisible();
  await pictures('ask');

  await show({
    failed: true,
    pack: [
      packed(3),
      packed(90, 1, { note: 'הקובץ הוחלף' }),
      packed(102, 2),
      packed(200, 2, { course: { id: 9, name: '2027 א אנטומיה כהן דנה' } }),
    ],
  });
  await expect(panel.locator('.pill.warn')).toHaveCount(1);
  await expect(panel.locator('.course-card').last()).toContainText('לא מופיע ברשימת הקורסים');
  await pictures('gone');

  await show({ pack: [packed(16, 1, { name: long, note: 'הפתרון לתרגיל 4 נמצא בשקף 12.' })] });
  await openFirst();
  await pictures('long-name');
});

test(`search and the grade alert setting`, async ({ moodle }, info) => {
  test.slow();
  let release!: () => void;
  moodle.state.hold = new Promise<void>((resolve) => (release = resolve));
  moodle.state.failState = 103;
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const page = await extension.context.newPage();
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
  const search = page.getByRole('search');
  const field = search.locator('input');
  const results = search.locator('.search-results .row');
  const shootBoth = (name: string) => shootWidths(page, info, `files-search-${name}`);

  await expect(results).toHaveCount(0);
  await shootBoth('empty');
  await field.fill('מטלה');
  await expect(search.getByRole('status')).toContainText('טוענים');
  await shootBoth('loading');
  release();
  moodle.state.hold = undefined;

  await expect(results).toHaveCount(2);
  // Locked: the course page explains why.
  await expect(results.getByRole('link', { name: 'פתרון המטלה' })).toHaveAttribute(
    'href',
    `${moodle.url}/course/view.php?id=101`,
  );
  await expect(search.locator('.notice')).toContainText('לא נבדק');
  await shootBoth('failed');

  // Enter goes to the first result and opens nothing.
  const pages = extension.context.pages().length;
  await field.press('Enter');
  await expect(results.first().locator('a')).toBeFocused();
  expect(extension.context.pages()).toHaveLength(pages);

  // The results stand in for the files, which come back as they were.
  const list = page.locator('.files-list');
  await expect(list).toBeHidden();
  await field.fill('');
  await expect(list).toBeVisible();
  const fold = list.locator('details').first();
  await fold.locator('summary').click();
  await field.fill('מ');
  await expect(list).toBeVisible();
  await field.fill('מטלה');
  await expect(list).toBeHidden();
  await field.fill('');
  await expect(fold).toHaveAttribute('open');
  await field.fill('מטלה');

  // The text stays when switching tabs.
  await openTab(page, 'tasks');
  await openTab(page, 'files');
  await expect(field).toHaveValue('מטלה');

  await field.fill('ציון');
  await expect(results).toHaveCount(3);
  await expect(results.first().locator('a')).toHaveAttribute(
    'href',
    'https://wwwi.colman.ac.il/yedion/login.aspx',
  );

  moodle.state.failState = 0;
  await search.getByRole('button', { name: 'עדכון הרשימה' }).click();
  await expect(search.locator('.notice')).toHaveCount(0);
  await field.fill('מטלה');
  await expect(results).toHaveCount(2);
  await shootBoth('results');
  await field.fill('ציון');
  await expect(results.filter({ hasText: 'בתפריט של מידע-נט' })).not.toHaveCount(0);
  await shootBoth('yedion');

  moodle.state.files.push(
    'סיכום הרצאה 12 - Introduction to Object-Oriented Programming בשפת Java (גרסה מעודכנת 2027).pdf',
  );
  await search.getByRole('button', { name: 'עדכון הרשימה' }).click();
  await field.fill('Object');
  await expect(results).toHaveCount(1);
  await shootBoth('long');
  await field.fill('qqqq');
  await expect(search.getByRole('status')).toContainText('לא נמצאו');
  await shootBoth('none');

  await extension.context.clearCookies();
  await field.fill('מטלה');
  await search.getByRole('button', { name: 'עדכון הרשימה' }).click();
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
    await shoot(options, info, `settings-alerts-${width}`);
  }
});

test(`calendar file`, async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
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
  const url = `chrome-extension://${extension.id}/dashboard.html#week`;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(url);
  await page.bringToFront();
  const card = page.locator('section.calendar-fold');
  const summary = card.locator('summary');
  const save = card.locator('button.cal-save');
  const name = 'הורדת קובץ ליומן';
  const noExams = 'בקובץ לא יהיו מבחנים.';
  const rows = (of: Page, group: 'tasks' | 'exams') =>
    of.locator(`section.calendar-fold ul[aria-labelledby="cal-${group}"] li`);
  const shootBoth = (of: Page, shot: string) => shootWidths(of, info, `week-calendar-${shot}`);
  /** Downloads, and returns the file's name and text with the folded lines joined. */
  const download = async (of: Page) => {
    const started = of.waitForEvent('download');
    await of.locator('section.calendar-fold button.cal-save').click();
    const file = await started;
    const text = readFileSync(await file.path(), 'utf8').replace(/\r\n /g, '');
    return { file: file.suggestedFilename(), text };
  };

  await expect(card.locator('details')).not.toHaveAttribute('open');
  await expect(page.locator('#panel-week')).toContainText('305ב בניין ב');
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
  await expect(rows(page, 'exams').first().locator('.cal-title')).toHaveCSS('direction', 'rtl');
  const title = await rows(page, 'tasks').first().locator('.cal-title').innerText();
  const kept = await rows(page, 'tasks').nth(1).locator('.cal-title').innerText();
  await rows(page, 'tasks').first().locator('input').uncheck();
  await expect(save).toHaveText(`${name} (${homework + 2})`);
  const all = card.getByRole('checkbox', {
    name: 'בחירת הכול: מטלות',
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
  await expect(card.getByRole('status')).toContainText('ההורדה התחילה');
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
      path: info.outputPath(`calendar-focus-${colorScheme}.png`),
    });
  }

  const unconnected = await context.newPage();
  await pretendUnconnected(unconnected);
  await unconnected.goto(url);
  await unconnected.locator('section.calendar-fold summary').click();
  await expect(unconnected.locator('section.calendar-fold')).toContainText(noExams);
  await expect(unconnected.locator('section.calendar-fold button.cal-save')).toBeEnabled();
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
  await expect(card).toContainText('בקובץ לא יהיו מטלות.');
  await expect(card).toContainText(noExams);
  await expect(save).toHaveCount(0);
  await shootBoth(page, 'nothing');
  yedion.close();
});

test(`a hidden file stays hidden until it is brought back`, async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  const baseUrl = moodle.url;
  await configure(extension, baseUrl);
  const items = [1, 2].map((id) => ({
    id,
    name: `סילבוס ${id}`,
    module: 'resource',
    url: `${baseUrl}/mod/resource/view.php?id=${id}`,
  }));
  await worker.evaluate((data) => chrome.storage.local.set(data), {
    searchIndex: { baseUrl, at: Date.now(), courses: [{ id: 101, name: 'אלגברה', items }] },
    // Saved, so that the page never waits for the worker's answer about the courses.
    tracker: {
      baseUrl,
      fetchedAt: Date.now(),
      courses: [{ id: 101, name: 'אלגברה', activities: [], posts: [] }],
    },
  });
  const page = await context.newPage();
  // Column titles only show on a wide window.
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
  const panel = page.locator('#panel-files');
  const hide = panel.getByRole('button', { name: 'הסתרה: סילבוס 1', exact: true });
  const unhide = panel.getByRole('button', { name: 'ביטול הסתרה: סילבוס 1' });
  const link = panel.getByRole('link', { name: 'סילבוס 1' });
  // Column titles only while some row is under them, and they keep their place.
  const titles = panel.locator('.colhead');
  const section = titles.getByText('נושא בקורס');
  await expect(panel.locator('summary')).toBeVisible();
  await expect(titles).toBeHidden();
  await panel.locator('summary').click();
  await expect(titles).toBeVisible();
  await expect(section).toBeHidden();
  await panel.locator('summary').click();
  await expect(titles).toBeHidden();
  await panel.locator('summary').click();
  // Or the click scrolls, and the two places are not comparable.
  await hide.scrollIntoViewIfNeeded();
  const box = await hide.boundingBox();
  await hide.click();
  await expect(unhide).toBeFocused();
  await expect(link).toHaveCount(0);
  // Nothing moved: the undo is where the mouse is.
  const after = await unhide.boundingBox();
  expect(after!.y).toBe(box!.y);
  expect(after!.x).toBe(box!.x);

  await page.reload();
  await panel.locator('summary').click();
  await expect(panel.getByRole('link', { name: 'סילבוס 2' })).toBeVisible();
  await expect(link).toHaveCount(0);
  await panel.getByRole('checkbox', { name: 'הצגת מוסתרים (1)' }).check();
  await expect(link).toBeVisible();
  await unhide.click();
  await expect(hide).toBeFocused();
  await expect(panel.getByRole('checkbox')).toHaveCount(0);

  await page.reload();
  await panel.locator('summary').click();
  await expect(link).toBeVisible();

  // A course with only hidden files has no row to title.
  await hide.click();
  await panel.getByRole('button', { name: 'הסתרה: סילבוס 2', exact: true }).click();
  // The new label shows that it was saved.
  await expect(panel.getByRole('button', { name: 'ביטול הסתרה: סילבוס 2' })).toBeVisible();
  await page.reload();
  await expect(panel.getByText('כל החומרים בקורס הזה מוסתרים')).toBeVisible();
  await expect(titles).toBeHidden();
});

test('the late mark and the next task lead to different places; settings are one click', async ({
  moodle,
}) => {
  const address = (id: number) => `${moodle.url}/mod/assign/view.php?id=${id}`;
  moodle.state.events = [
    // Late, and Moodle still takes it.
    { ...assignment(1, -5), url: address(1), action: { actionable: true } },
    { ...assignment(2, 60), url: address(2) },
  ];
  const extension = await start(test.info().outputPath('profile'));
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);

  // A settings tab that is already open would only be focused: close it, to see one open.
  const closeSettings = async () => {
    for (const tab of context.pages()) if (tab.url().includes('options.html')) await tab.close();
  };
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('a.item')).toHaveCount(2);
  await closeSettings();
  const fromPopup = context.waitForEvent('page');
  await popup.getByRole('button', { name: 'הגדרות' }).click();
  await expect(await fromPopup).toHaveURL(/options\.html/);

  const page = await context.newPage();
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#week`);
  const late = page.locator('.now a.late');
  const next = page.locator('.now a[target="_blank"]');
  await expect(late).toContainText('באיחור');
  await expect(next).toHaveAttribute('href', address(2));
  await late.click();
  await expect(page).toHaveURL(/#tasks$/);
  // The mock has no page there, so the request is what shows where the link goes.
  const asked = context.waitForEvent('request', (request) => request.url() === address(2));
  const opened = context.waitForEvent('page');
  await next.click();
  await asked;
  // Gone before the next new tab is waited for.
  await (await opened).close();
  await expect(page).toHaveURL(/#tasks$/);

  await closeSettings();
  const fromDashboard = context.waitForEvent('page');
  await page.locator('header').getByRole('button', { name: 'הגדרות' }).click();
  await expect(await fromDashboard).toHaveURL(/options\.html/);
});

test('the filters of the tests tab, with Back and typed numbers; nothing moves after Seen', async ({
  moodle,
}) => {
  const extension = await start(test.info().outputPath('profile'));
  const { context, worker } = extension;
  await configure(extension, moodle.url);
  const data = tabsData(moodle.url);
  // The new message is the oldest of its course: it is at the top only because it is new.
  const course = data.tracker.courses[0] as {
    posts: object[];
    changes: { posts: object[] };
  };
  const oldest = course.posts.at(-1)!;
  course.changes.posts = [{ ...oldest, at: 0, url: `${moodle.url}/mod/forum/view.php?id=1` }];
  await worker.evaluate((data) => chrome.storage.local.set(data), data);
  const page = await context.newPage();
  // The saved data is the whole story.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  const panel = page.locator('#panel-tests');
  const chip = (view: string) => panel.locator(`.chip[href="#tests${view}"]`);
  await expect(panel.locator('.exam-date')).toHaveCount(4);
  await openCards(page);
  await expect(panel.locator('.exam-date').first()).toBeVisible();
  await panel.locator('.needed summary').click();
  const typed = panel.locator('.needed input').first();
  await typed.fill('80');

  await chip('/grades').focus();
  await page.keyboard.press('Enter');
  await expect(chip('/grades')).toHaveAttribute('aria-current', 'true');
  await expect(chip('/grades')).toBeFocused();
  await expect(panel.locator('.exam-date')).toHaveCount(0);
  await expect(panel.locator('.tasks-part .row').first()).toBeVisible();
  await expect(page.locator('.tabs [aria-current]')).toHaveAttribute('href', '#tests');
  await expect(typed).toHaveValue('80');

  await chip('/exams').click();
  await expect(panel.locator('.exam-date')).toHaveCount(4);
  await expect(panel.locator('.tasks-part, .inside details')).toHaveCount(0);
  await expect(typed).toHaveValue('80');
  await page.goBack();
  await expect(chip('/grades')).toHaveAttribute('aria-current', 'true');
  await page.goBack();
  await expect(chip('')).toHaveAttribute('aria-current', 'true');
  await page.goForward();
  await expect(chip('/grades')).toHaveAttribute('aria-current', 'true');
  await expect(typed).toHaveValue('80');
  // The top line leads to the exams.
  await page.locator('.now a[href^="#tests/exams"]').click();
  await expect(chip('/exams')).toHaveAttribute('aria-current', 'true');

  await openTab(page, 'posts');
  await openCards(page);
  const marked = page.locator('#panel-posts .row .new');
  await expect(marked).toHaveCount(1);
  const places = () =>
    page
      .locator('#panel-posts .row')
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.querySelector('.title')!.textContent,
          !!row.closest('.part'),
          row.getBoundingClientRect().y,
        ]),
      );
  const before = await places();
  await page.locator('header .seen').click();
  await expect(marked).toHaveCount(0);
  expect(await places()).toEqual(before);
});

test(`the list stays open in the side panel`, async ({ moodle }, info) => {
  moodle.state.events = [assignment(1, 10)];
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);

  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/sidepanel.html`);
  await expect(page.locator('a.item')).toHaveCount(1);
  expect(await fitsWidth(page)).toBe(true);
  moodle.state.events = [assignment(1, 10), assignment(2, 60)];
  // Another part of the extension refreshes, and the open panel follows.
  const popup = await openPage(extension, 'popup');
  await expect(page.locator('a.item')).toHaveCount(2);

  // The popup closes itself once the panel is open.
  const closed = popup.waitForEvent('close');
  await popup.getByRole('button', { name: 'השארת הרשימה פתוחה בצד' }).click();
  await closed;
  await expect
    .poll(() =>
      worker.evaluate(
        async () =>
          (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL' as never] })).length,
      ),
    )
    .toBe(1);
});

test('a file added later is listed as recent, only after the second load', async ({
  moodle,
}, info) => {
  // Or Moodle's own "new" mark would list the first file by itself.
  moodle.state.changedAt = 0;
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const page = await extension.context.newPage();
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
  const panel = page.locator('#panel-files');
  const recent = panel.locator('.recent');
  await expect(panel.locator('summary').first()).toBeVisible();
  await expect(recent).toHaveCount(0);
  moodle.state.files.push('סיכום הרצאה 2');
  // The course was a card when the tab opened, and stays one: what is new is inside it.
  await panel.locator('summary').first().click();
  // The button at the top loads the files too.
  await page.locator('.refresh').click();
  await expect(recent.getByRole('heading', { name: 'נוספו או עודכנו לאחרונה' })).toBeVisible();
  await expect(recent.locator('.row')).toHaveCount(1);
  // Also on the card itself, for when it is closed.
  await expect(panel.locator('summary').first()).toContainText('עודכן לאחרונה');
  await expect(recent.locator('.row')).toContainText('סיכום הרצאה 2');
  await expect(recent.locator('.row')).toContainText('נמצא לראשונה ב-');
});

test('the popup shows a lesson and its Zoom once, and the open panel follows the timetable', async ({
  moodle,
}, info) => {
  const soon = Math.floor(Date.now() / 1000) + 3 * 3600;
  moodle.state.events = [
    { ...assignment(1, 3), modulename: 'zoom', timesort: soon, timeduration: 3600 },
  ];
  const extension = await start(info.outputPath('profile'));
  const { worker } = extension;
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const popup = await openPage(extension, 'popup');
  // No lessons were read yet: the meeting, and a line that says so.
  await expect(popup.getByRole('heading', { name: 'מפגש Zoom הבא' })).toBeVisible();
  await expect(
    popup.getByRole('link', { name: 'השיעור הבא יופיע כאן אחרי כניסה למידע‑נט.' }),
  ).toBeVisible();

  const course = await worker.evaluate(async () => {
    const { cache } = (await chrome.storage.local.get('cache')) as {
      cache: {
        items: { course: { id: number; name: string } }[];
        courses: { id: number; name: string }[];
      };
    };
    return cache.courses.find((c) => c.id === cache.items[0]!.course.id)!.name;
  });
  const lessons = (room: string) => ({
    lessons: {
      readAt: Date.now(),
      items: [
        {
          start: soon * 1000,
          end: soon * 1000 + 3_600_000,
          title: course.replace(/^\d{4} \S+ /, ''),
          room,
        },
      ],
    },
  });
  await worker.evaluate((data) => chrome.storage.local.set(data), lessons('101'));
  await expect(popup.getByRole('heading', { name: 'השיעור הבא' })).toBeVisible();
  await expect(popup.getByRole('heading', { name: 'מפגש Zoom הבא' })).toHaveCount(0);
  const row = popup.locator('section', { hasText: 'השיעור הבא' }).locator('a.item');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('101 · קישור ל-Zoom');

  const panel = await extension.context.newPage();
  await panel.setViewportSize({ width: 320, height: 700 });
  await panel.goto(`chrome-extension://${extension.id}/sidepanel.html`);
  await expect(panel.getByText('101 · קישור ל-Zoom')).toBeVisible();
  await worker.evaluate((data) => chrome.storage.local.set(data), lessons('202'));
  await expect(panel.getByText('202 · קישור ל-Zoom')).toBeVisible();
  expect(await fitsWidth(panel)).toBe(true);
});

test('a test file comes with one press, with no מידע-נט tab open', async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const row = (name: string) => ({
    course: '900001 מבוא לדוגמאות',
    lecturer: '',
    sitting: "א'",
    appealBy: '',
    grade: '88',
    name,
    solution: true,
    notebook: true,
  });
  const saved = { ...row('מבחן אמצע 1'), key: "900001 מבוא לדוגמאות|מבחן אמצע 1|א'" };
  await worker.evaluate((data) => chrome.storage.local.set(data), {
    tests: { readAt: Date.now(), tests: [saved] },
  });
  const downloads: string[] = [];
  // Also tabs that open and close again at once, as for a file aimed at a new tab.
  let newTabs = 0;
  context.on('page', (page) => {
    newTabs++;
    page.on('download', (download) => downloads.push(download.suggestedFilename()));
  });
  const dashboard = await context.newPage();
  // Short, so that the row is pressed with the top of the page out of sight. The tabs, the column
  // titles and the open card's name are sticky, and take the top of it.
  await dashboard.setViewportSize({ width: 1100, height: 480 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  const panel = dashboard.locator('#panel-tests');
  // The press reads the site, which then adds the second test of the mock.
  const first = panel.locator('.row').filter({ hasText: 'מבחן אמצע 1' });
  const notebook = first.locator('button.file').first();
  const solution = first.locator('button.file').nth(1);
  const line = first.locator('.file-line');
  await expect(first).toBeAttached();
  await openCards(dashboard);
  const press = async (button: typeof notebook) => {
    await button.evaluate((b) => b.scrollIntoView({ block: 'center' }));
    await button.click();
  };
  const active = () =>
    worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  const tabs = () => context.pages().length;
  const before = tabs();
  newTabs = 0;

  await press(notebook);
  await expect(line).toContainText('פותחים את מידע-נט');
  await expect(solution).toHaveAttribute('aria-disabled', 'true');
  await expect(line).toHaveText('ההורדה התחילה.');
  await expect(line).toBeInViewport();
  await expect.poll(() => downloads).toEqual(['notebook.pdf']);
  expect(await active()).toContain('dashboard.html');
  expect(tabs()).toBe(before + 1);
  expect(await dashboard.evaluate(() => scrollY)).toBeGreaterThan(0);

  // The same tab again, with nothing to open first.
  await press(solution);
  await expect.poll(() => downloads).toEqual(['notebook.pdf', 'solution.pdf']);
  expect(tabs()).toBe(before + 1);
  expect(newTabs).toBe(1);

  // The user's own tab on the contact form is left alone.
  await context.pages().at(-1)!.close();
  const contact = await context.newPage();
  await contact.goto(`${yedion.url.toLowerCase()}?form`);
  await dashboard.bringToFront();
  await press(notebook);
  await expect.poll(() => downloads.length).toBe(3);
  await expect(contact.locator('h2')).toHaveText('פניה למרצה');
  expect(yedion.sent).toEqual([]);
  expect(yedion.contacts).toEqual([]);

  // Not logged in: after a while the tab comes to the front, and the download goes on.
  for (const page of context.pages().slice(before)) await page.close();
  yedion.state.loggedOut = true;
  await dashboard.bringToFront();
  const opened = context.waitForEvent('page');
  await press(notebook);
  const site = await opened;
  await expect(line).toContainText('צריך להתחבר למידע-נט', { timeout: 20_000 });
  await expect.poll(active).toContain('/yedion/login.aspx');
  yedion.state.loggedOut = false;
  await site.getByRole('link', { name: 'כניסה' }).click();
  await expect.poll(() => downloads.length).toBe(4);
  await expect(line).toHaveText('ההורדה התחילה.');
  yedion.close();
});

test('the timetable of both semesters loads with one press', async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1440, height: 800 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#week/semester`);
  const panel = dashboard.locator('#panel-week');
  const load = panel.getByRole('button', { name: 'טעינת המערכת' });
  await expect(load).toBeVisible();
  const before = context.pages().length;

  await load.click();
  await expect(panel.locator('[data-line="semesters-main"]')).toHaveText('המערכת עודכנה.');
  // "שנתי", not the semester that was chosen.
  expect(yedion.state.semesters).toEqual(['0']);
  await expect.poll(() => context.pages().length).toBe(before);
  const lessons = panel.locator('.sem li');
  await expect(lessons).toHaveCount(4);
  await expect(panel.getByRole('button', { name: 'סמסטר ב׳' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await panel.getByRole('button', { name: 'סמסטר א׳' }).click();
  await expect(lessons).toHaveCount(1);
  await expect(lessons).toContainText('16:00–19:15');
  await expect(lessons).toContainText('מקוון');

  await panel.getByRole('button', { name: 'סמסטר ב׳' }).click();
  await dashboard.setViewportSize({ width: 400, height: 700 });
  await expect.poll(() => fitsWidth(dashboard)).toBe(true);
  yedion.close();
});

test('the course grades of every year load with one press', async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1440, height: 800 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests/grades`);
  const panel = dashboard.locator('#panel-tests');
  const before = context.pages().length;

  await panel.getByRole('button', { name: 'טעינת ציוני הקורס' }).click();
  await expect(panel.locator('[data-line="grades-main"]')).toHaveText('ציוני הקורס עודכנו.');
  // All years, the whole year.
  expect(yedion.state.grades).toEqual(['-1 0']);
  await expect.poll(() => context.pages().length).toBe(before);
  await expect(panel).toContainText('ברשימת הציונים במידע-נט: 2 עוד בלי ציון.');
  await expect(panel.getByRole('button', { name: 'עדכון ציוני הקורס' })).toBeVisible();
  // A course that the mock Moodle does not have.
  const extra = panel.locator('.more-grades');
  await expect(extra.locator('summary')).toHaveText('קורסים נוספים (1)');
  await extra.locator('summary').click();
  await expect(extra).toContainText('זכוי');
  expect(yedion.sent).toEqual([]);
  yedion.close();
});

test('the exam dates load with one press', async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const contact = await context.newPage();
  await contact.goto(`${yedion.url.toLowerCase()}?form`);
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1100, height: 700 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#tests`);
  const panel = dashboard.locator('#panel-tests');
  const box = panel.locator('.box').filter({ hasText: 'מועדי המבחנים יופיעו כאן' });
  // Both lists are missing: one box, the exams first.
  await expect(box).toContainText('הצגת מחברות - בחינה');
  await expect(box.locator('a.button')).toHaveCount(0);
  const load = panel.getByRole('button', { name: 'טעינת מועדי המבחנים' });
  const active = () =>
    worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  const before = context.pages().length;
  const rows = panel.locator('.row').filter({ hasText: 'מבחן סופי' });
  const line = panel.locator('[data-line="exams-main"]');

  await load.click();
  await expect(line).toContainText('קוראים את מועדי המבחנים');
  await expect(line).toHaveText('מועדי המבחנים עודכנו.');
  await expect(rows.first()).toBeAttached();
  await openCards(dashboard);
  await expect(rows.first()).toBeVisible();
  await expect(line).toBeFocused();
  expect(await active()).toContain('dashboard.html');
  await expect.poll(() => context.pages().length).toBe(before);
  // The site's own choices, untouched.
  expect(yedion.state.plan).toEqual(['2027 1']);
  await expect(contact.locator('h2')).toHaveText('פניה למרצה');
  expect(yedion.sent).toEqual([]);
  expect(yedion.contacts).toEqual([]);

  // Again, from the button under the exams filter, with a room that was set since.
  await dashboard.locator('.chip[href="#tests/exams"]').click();
  yedion.state.room = '512';
  const update = panel.locator('.read-at').getByRole('button', { name: 'עדכון מועדי המבחנים' });
  const again = panel.locator('.exams-again');
  await update.click();
  await expect(again.locator('[data-line]')).toHaveText('מועדי המבחנים עודכנו.');
  await expect(rows.first()).toContainText('512');
  await expect.poll(() => context.pages().length).toBe(before);

  yedion.state.brokenExams = true;
  await update.click();
  await expect(again.locator('[data-line]')).toContainText('לא הצלחנו לטעון');
  await expect(panel.locator('.notice').filter({ hasText: 'לא ניתן היה לקרוא' })).toBeVisible();
  await expect(rows.first()).toContainText('512');
  await expect.poll(() => context.pages().length).toBe(before);
  yedion.close();
});

test('messages between two specific dates', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#posts`);
  const panel = page.locator('#panel-posts');
  const rows = panel.locator('.row');
  const select = panel.getByLabel('פורסמו:');
  await expect(rows.first()).toBeAttached();
  await openCards(page);
  await expect(rows.first()).toBeVisible();
  await select.selectOption('dates');
  // Both empty: nothing is hidden.
  const clear = panel.getByRole('button', { name: 'הצגת כל התאריכים' });
  await expect(clear).toHaveCount(0);
  await panel.getByLabel('מתאריך').fill('2001-01-01');
  await panel.getByLabel('עד תאריך').fill('2001-12-31');
  await expect(panel).toContainText('אין מה להציג בתאריכים האלה.');
  await expect(rows).toHaveCount(0);
  await expect(panel).toContainText('מחוץ לתאריכים שנבחרו:');
  await clear.click();
  await expect(select).toBeFocused();
  await expect(rows.first()).toBeVisible();
});

test('a lesson with a message about it, and an exam that moved', async ({ moodle }, info) => {
  test.slow();
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const at = (ahead: number) => Date.now() + ahead * 86_400_000;
  const date = (ahead: number) =>
    new Date(at(ahead)).toLocaleDateString('en-GB', { timeZone: 'Asia/Jerusalem' });
  const title = `ביטול שיעור ${date(1)} וגם ${date(9)}`;
  moodle.state.extraPost = title;

  const readExamPage = async () => {
    const site = await context.newPage();
    await site.goto('https://wwwi.colman.ac.il/yedion/exams');
    await site.waitForTimeout(500);
    await site.close();
  };
  await readExamPage();
  yedion.state.ahead = 13;
  yedion.state.later = 41;
  yedion.state.room = '512';
  await readExamPage();

  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1440, height: 700 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#week`);
  const href = `${moodle.url}/mod/forum/discuss.php?d=7357`;
  await expect(dashboard.locator(`#panel-posts a[href="${href}"]`)).toBeAttached();
  await worker.evaluate(async () => {
    const { tracker } = (await chrome.storage.local.get('tracker')) as {
      tracker: { courses: { id: number; name: string }[] };
    };
    const name = tracker.courses.find((c) => c.id === 101)!.name.replace(/^\d{4} \S+ /, '');
    const day = 86_400_000;
    await chrome.storage.local.set({
      lessons: {
        readAt: Date.now(),
        items: [1, 2, 9].map((ahead) => {
          const start = Date.now() + ahead * day;
          return { start, end: start + 5_400_000, title: name, room: '305ב בניין ב' };
        }),
      },
    });
  });

  const week = dashboard.locator('#panel-week');
  // Tomorrow's lesson, not the one after it.
  // The last section is "בהמשך".
  const mark = week.locator('.sem section:not(:last-child) a.changed');
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveText('יש הודעה על שינוי');
  await expect(mark).toHaveAttribute('href', href);
  await expect(mark).toHaveAttribute('title', title);
  await expect(mark).toHaveAttribute('aria-label', `יש הודעה על שינוי: ${title}`);
  // A lesson after the columns keeps its line for the message about it.
  await expect(week.locator('.sem section', { hasText: 'בהמשך' }).locator('a.changed')).toHaveCount(
    1,
  );
  await expect(week.locator('div.foot')).toContainText('לפי הכותרת בלבד');
  const line = dashboard.locator('.now');
  await expect(line.locator('a.changed')).toHaveAttribute('href', href);
  await expect(line.locator('a.changed')).toHaveText('יש הודעה');
  await expect(line).toContainText('התאריך שונה');
  await openFolds(dashboard);
  await shootWidths(dashboard, info, 'week', [1440, 1100, 400]);

  await dashboard.setViewportSize({ width: 1440, height: 700 });
  await openTab(dashboard, 'tests');
  const tests = dashboard.locator('#panel-tests');
  // The cards are open by now: the mark is on the closed card only.
  await expect(tests.locator('summary .pill').filter({ hasText: 'יש שינוי' })).toBeAttached();
  await openFolds(dashboard);
  const moved = tests.locator('.row').filter({ hasText: 'התאריך שונה' });
  await expect(moved).toHaveCount(2);
  await expect(moved.first()).toContainText('לפני השינוי:');
  await expect(moved.first()).toContainText('16:00');
  await expect(moved.first()).toContainText('נקבע חדר');
  await shootWidths(dashboard, info, 'tests', [1440, 400]);
  await dashboard.locator('.chip[href="#tests/exams"]').click();
  await expect(moved).toHaveCount(2);

  const popup = await openPage(extension, 'popup');
  const link = popup.locator('a.changed');
  await expect(link).toHaveAttribute('href', href);
  // Outside the card's own link.
  await expect(popup.locator('a.item a')).toHaveCount(0);
  await expect(popup.locator('a.item', { hasText: 'התאריך שונה' })).toHaveCount(1);
  expect(await fitsWidth(popup)).toBe(true);
  await shoot(popup, info, 'popup');

  const options = await openPage(extension, 'options');
  await expect(options.getByText('מועדי מבחנים וערעורים מתעדכנים')).toBeVisible();
  await shootWidths(options, info, 'settings', [1440, 400]);
  yedion.close();
});

test('the three cards, and the chosen topic in a narrow window', async ({ moodle }) => {
  test.slow();
  const extension = await start(test.info().outputPath('profile'));
  const { context, worker } = extension;
  // Not logged in: the worker must not replace the saved data with the mock's.
  await configure(extension, moodle.url);
  const data = tabsData(moodle.url);
  // A late one, and a next one whose long name makes its card the tall one.
  const long = 'עבודת הגשה מסכמת עם שם ארוך מאוד '.repeat(5);
  const extra = (id: number, title: string, days: number) => ({
    ...data.cache.items[0]!,
    id,
    title,
    at: Date.now() + days * 86_400_000,
    url: `${moodle.url}/mod/assign/view.php?id=${id}`,
  });
  data.cache.items.push(extra(98, long, 1), extra(99, 'באיחור', -3));
  const start1 = Date.now() + 2 * 86_400_000;
  await worker.evaluate((data) => chrome.storage.local.set(data), {
    ...data,
    lessons: {
      readAt: Date.now(),
      items: [
        { title: 'שיעור לדוגמה', room: '101 בניין לדוגמה', start: start1, end: start1 + 3_600_000 },
      ],
    },
    exams: { items: [], readAt: Date.now() },
  });
  const page = await context.newPage();
  // The saved data is the whole story.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
  await expect(page.locator('.now .tile .main')).toHaveCount(3);
  const heights = await page
    .locator('.now .tile')
    .evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().height));
  expect(new Set(heights).size, `heights ${heights.join()}`).toBe(1);

  // The whole card is the main link, but the late mark is its own.
  const hit = (selector: string, corner: boolean) =>
    page.locator(selector).evaluate((element, corner) => {
      const box = element.getBoundingClientRect();
      const x = corner ? box.left + 4 : box.left + box.width / 2;
      const y = corner ? box.bottom - 4 : box.top + box.height / 2;
      return document.elementFromPoint(x, y)!.closest('a')?.className;
    }, corner);
  expect(await hit('.now .tile.task', true)).toContain('main');
  expect(await hit('.now .tile.task .late', false)).toBe('late');

  for (const width of [1440, 1000, 700, 400]) {
    await page.setViewportSize({ width, height: 700 });
    expect(await fitsWidth(page), `at ${width}`).toBe(true);
  }

  // Opened by address, and chosen on the page.
  const inView = (topic: string) =>
    page.locator(`.topics [href="#posts/${topic}"]`).evaluate((chip) => {
      const line = chip.parentElement!.getBoundingClientRect();
      const box = chip.getBoundingClientRect();
      return box.left >= line.left - 1 && box.right <= line.right + 1;
    });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#posts/help`);
  await page.reload();
  await expect(page.locator('#panel-posts')).toBeVisible();
  await expect.poll(() => inView('help')).toBe(true);
  expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0]);
  await page.locator('.topics [href="#posts/dates"]').click();
  await expect.poll(() => inView('dates')).toBe(true);
  await page.locator('.tabs [href="#tasks"]').click();
  await page.goBack();
  await expect.poll(() => inView('dates')).toBe(true);
});

test('narrower windows: cards, header, settings and the popup keep their places', async ({
  moodle,
}) => {
  test.slow();
  moodle.state.events = Array.from({ length: 14 }, (_, i) => assignment(i + 1, i + 2));
  const extension = await start(test.info().outputPath('profile'));
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);

  // The popup's button has a shadow that hides what scrolls under it, and nothing after it.
  for (const [name, height] of [
    ['popup', 600],
    ['sidepanel', 500],
  ] as const) {
    const page = await context.newPage();
    await page.setViewportSize({ width: name === 'popup' ? 376 : 320, height });
    await page.goto(`chrome-extension://${extension.id}/${name}.html`);
    await expect(page.locator('a.item').nth(13)).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const covered = await page.locator('.dashboard-link').evaluate((link) => {
      // "color x y blur spread", one group for each shadow.
      const reach = getComputedStyle(link)
        .boxShadow.split(/,(?![^(]*\))/)
        .map((shadow) => {
          const [, y = 0, , spread = 0] = shadow.replace(/\w+\([^)]*\)/, '').match(/-?[\d.]+/g)!;
          return Number(y) + Number(spread);
        });
      // The first link or button under it, wherever it stands in the page.
      const all = [...document.querySelectorAll('a, button')];
      const under = all[all.indexOf(link) + 1];
      // In the side panel the button is the last thing: it may not cover the list above it.
      if (!under) {
        const items = [...document.querySelectorAll('a.item')].filter((i) => i.checkVisibility());
        const last = items.at(-1)!.getBoundingClientRect();
        return { over: last.bottom - link.getBoundingClientRect().top, hit: true, under: '' };
      }
      const next = under.getBoundingClientRect();
      const top = document.elementFromPoint(next.left + next.width / 2, next.top + 1);
      return {
        over: link.getBoundingClientRect().bottom + Math.max(...reach) - next.top,
        hit: under.contains(top),
        under: under.textContent,
      };
    });
    expect(covered.over, name).toBeLessThanOrEqual(0.5);
    expect(covered.hit, name).toBe(true);
    if (name === 'popup') expect(covered.under).toBe('השארת הרשימה פתוחה בצד');
    await page.close();
  }

  // Settings at 400 px: "saved" takes no line of its own, a failure does.
  const options = await context.newPage();
  await options.addInitScript(() => {
    const real = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = ((values: object) =>
      sessionStorage.full
        ? Promise.reject(new Error('full'))
        : real(values as never)) as typeof chrome.storage.local.set;
  });
  await options.setViewportSize({ width: 400, height: 700 });
  await options.goto(`chrome-extension://${extension.id}/options.html`);
  const tall = () => options.evaluate(() => document.querySelector('main')!.offsetHeight);
  await expect(options.locator('input[type=checkbox]').first()).toBeEnabled();
  await expect(options.locator('select').last()).toBeEnabled();
  await expect(options.getByText('הבדיקה הראשונה תושלם לבד')).toBeVisible();
  const before = await tall();
  const saved = options.locator('.ok-mark', { hasText: 'נשמר' });
  await options.locator('input[type=checkbox]').first().click();
  await expect(saved).toHaveCount(1);
  expect(await tall(), 'reminders').toBe(before);
  await options.locator('input[type=checkbox]').first().click();
  await options.locator('select').first().selectOption('7');
  await expect(saved).toHaveCount(2);
  expect(await tall(), 'how long before').toBe(before);
  await options.locator('select').last().selectOption('60');
  await expect(saved).toHaveCount(3);
  expect(await tall(), 'how often').toBe(before);
  const change = options.locator('button.change');
  await expect(change).toHaveCSS('text-decoration-line', 'underline');
  await expect(change).toHaveCSS('padding-left', '0px');
  await change.click();
  const cancel = options.getByRole('button', { name: 'ביטול' });
  await expect(cancel).toHaveCSS('text-decoration-line', 'none');
  await expect(cancel).not.toHaveCSS('padding-left', '0px');
  await cancel.click();
  await options.evaluate(() => (sessionStorage.full = '1'));
  await options.locator('input[type=checkbox]').first().click();
  await expect(options.locator('.set .error')).toBeVisible();
  expect(await fitsWidth(options)).toBe(true);
  // On a line of its own, under its control.
  const [control, failure] = await Promise.all([
    options.locator('.set .toggle').first().boundingBox(),
    options.locator('.set .error').boundingBox(),
  ]);
  expect(failure!.y).toBeGreaterThanOrEqual(control!.y + control!.height - 1);

  // The header at 400 px: the two buttons together, the time on one line, with and without "seen".
  const data = tabsData(moodle.url);
  // The nearest exam is far enough for its date to stand under the days.
  data.exams.items = data.exams.items.filter((exam) => exam.start > Date.now() + 5 * 86_400_000);
  const page = await context.newPage();
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 400, height: 700 });
  const header = () =>
    page.locator('header').evaluate((header) => {
      const middle = (selector: string) => {
        const box = header.querySelector(selector)!.getBoundingClientRect();
        return Math.round(box.top + box.height / 2);
      };
      const time = header.querySelector('.update')!;
      return {
        lines: Math.round(time.clientHeight / parseFloat(getComputedStyle(time).lineHeight)),
        together: middle('.refresh') === middle('.quiet'),
      };
    });
  for (const fresh of [0, 1]) {
    const tracker = structuredClone(data.tracker);
    if (!fresh) for (const course of tracker.courses) Object.assign(course, { changes: undefined });
    await worker.evaluate((data) => chrome.storage.local.set(data), { ...data, tracker });
    await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
    await page.reload();
    await expect(page.locator('.now .tile.exam .main')).toBeVisible();
    await expect(page.locator('header .seen')).toHaveCount(fresh);
    expect(await header(), `seen: ${fresh}`).toEqual({ lines: 1, together: true });
  }

  // Three cards side by side down to 48rem, then one under another and smaller.
  const columns = () =>
    page
      .locator('.now .tile')
      .evaluateAll(
        (tiles) => new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().left))).size,
      );
  const time = page.locator('.now .tile.exam b');
  for (const [width, count, size] of [
    [1440, 3, '20px'],
    [780, 3, '20px'],
    [760, 1, '20px'],
    [400, 1, '20px'],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    expect(await columns(), `at ${width}`).toBe(count);
    await expect(time).toHaveCSS('font-size', size);
    await expect(page.locator('.now .date').first()).toHaveCSS('white-space', 'nowrap');
    expect(await fitsWidth(page), `at ${width}`).toBe(true);
    const cut = await page.locator('.now b, .now .date').evaluateAll(
      (parts) =>
        parts.filter((part) => {
          const card = part.closest('.tile')!.getBoundingClientRect();
          const box = part.getBoundingClientRect();
          return box.left < card.left - 1 || box.right > card.right + 1;
        }).length,
    );
    expect(cut, `cut at ${width}`).toBe(0);
  }
});

test('files tab: courses as cards, and the open one keeps its place', async ({ moodle }, info) => {
  const extension = await start(info.outputPath('profile'));
  const { worker } = extension;
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const page = await extension.context.newPage();
  await page.setViewportSize({ width: 1440, height: 700 });
  // Course 1 has a new file; course 2 has many; the rest make the page long.
  await worker.evaluate((baseUrl) => {
    const courses = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `קורס ${i + 1}` }));
    const file = (id: number) => ({
      id,
      name: `קובץ ${id}`,
      url: `${baseUrl}/mod/resource/view.php?id=${id}`,
      module: 'resource',
    });
    return chrome.storage.local.set({
      tracker: {
        baseUrl,
        fetchedAt: Date.now(),
        courses: courses.map((c) => ({
          ...c,
          activities: [],
          posts: [],
          changes: {
            at: 1,
            posts: [],
            files: c.id === 1 ? [{ id: 100, title: 'קובץ 100', url: file(100).url }] : [],
          },
        })),
      },
      searchIndex: {
        baseUrl,
        at: Date.now(),
        courses: courses.map((c) => ({
          ...c,
          items:
            c.id === 2
              ? Array.from({ length: 25 }, (_, i) => file(201 + i))
              : [file(c.id * 100), file(c.id * 100 + 1)],
        })),
      },
    });
  }, moodle.url);
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
  const panel = page.locator('#panel-files');
  const cards = panel.locator('.course-card');
  await expect(cards).toHaveCount(61);
  const boxes = await Promise.all([0, 1, 2, 3].map((i) => cards.nth(i).boundingBox()));
  expect(new Set(boxes.slice(0, 3).map((b) => Math.round(b!.y))).size).toBe(1);
  expect(boxes[3]!.y).toBeGreaterThan(boxes[0]!.y);

  // The second of the first row: it takes the width, and its summary stays where it was pressed.
  const card = cards.filter({ has: page.getByRole('heading', { name: 'קורס 2', exact: true }) });
  const summary = card.locator('summary');
  const top = async () => (await summary.boundingBox())!.y;
  await summary.scrollIntoViewIfNeeded();
  let before = await top();
  await summary.click();
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
  const width = async (selector: string) =>
    (await panel.locator(selector).first().boundingBox())!.width;
  expect(await width('.course-card:has(details[open])')).toBe(await width('.cards'));
  // In line with the column title over the names (right to left: their right edges).
  const right = async (selector: string) => {
    const box = (await panel.locator(selector).first().boundingBox())!;
    return box.x + box.width;
  };
  expect(
    Math.abs((await right('.cols > span')) - (await right('details[open] .row .starred'))),
  ).toBeLessThanOrEqual(1);

  // A star in the card does not move.
  const star = card.locator('.sect .star').nth(10);
  await star.scrollIntoViewIfNeeded();
  const y = (await star.boundingBox())!.y;
  await star.click();
  await expect(card.locator('.pack .row')).toHaveCount(1);
  await expect.poll(async () => Math.abs((await star.boundingBox())!.y - y)).toBeLessThan(1);

  // Far down the list the summary is under the column titles, and closes from there.
  await card
    .locator('.sect .row')
    .nth(18)
    .evaluate((row) => row.scrollIntoView({ block: 'center' }));
  const titles = (await panel.locator('.colhead').boundingBox())!;
  expect(Math.abs((await top()) - (titles.y + titles.height))).toBeLessThanOrEqual(1);
  before = await top();
  await summary.click();
  await expect(card.locator('details')).not.toHaveAttribute('open');
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
});

test('a days filter in every tab', async ({ moodle }, info) => {
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const site = await context.newPage();
  await site.goto('https://wwwi.colman.ac.il/yedion/exams');
  await site.waitForTimeout(500);
  await site.close();
  await worker.evaluate((baseUrl) => {
    const day = 86_400_000;
    const file = (id: number, back?: number) => ({
      id,
      name: `קובץ ${id}`,
      module: 'resource',
      url: `${baseUrl}/mod/resource/view.php?id=${id}`,
      ...(back !== undefined && { seen: Date.now() - back * day }),
    });
    return chrome.storage.local.set({
      searchIndex: {
        baseUrl,
        at: Date.now(),
        courses: [{ id: 101, name: 'אלגברה', items: [file(1, 1), file(2, 40), file(3)] }],
      },
      lessons: {
        readAt: Date.now(),
        items: [2, 20].map((ahead) => {
          const start = Date.now() + ahead * day;
          return { start, end: start + 5_400_000, title: 'שיעור לדוגמה', room: '101' };
        }),
      },
    });
  }, moodle.url);

  const page = await context.newPage();
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
  const rows = (tab: string) => page.locator(`#panel-${tab} .row:visible`);
  const pick = (tab: string) => page.locator(`#panel-${tab} .dates select`);
  const fits = () => expect.poll(() => fitsWidth(page)).toBe(true);

  await expect(page.locator('#panel-tasks .row').first()).toBeAttached();
  await openCards(page);
  await expect(rows('tasks').first()).toBeVisible();
  const numbers = await page.locator('.tabs').innerText();
  await pick('tasks').selectOption('dates');
  await page.locator('#panel-tasks').getByLabel('מתאריך').fill('2001-01-01');
  await page.locator('#panel-tasks').getByLabel('עד תאריך').fill('2001-12-31');
  await expect(rows('tasks')).toHaveCount(0);
  await expect(page.locator('#panel-tasks')).toContainText('מחוץ לתאריכים שנבחרו:');
  await fits();

  await openTab(page, 'posts');
  await pick('posts').selectOption('month');
  await expect(page.locator('#panel-posts')).toContainText('מחוץ לתאריכים שנבחרו:');
  await fits();

  await openTab(page, 'tests');
  await page.locator('.chip[href="#tests/exams"]').click();
  await openCards(page);
  await expect(rows('tests')).toHaveCount(2);
  await pick('tests').selectOption('14');
  await expect(rows('tests')).toHaveCount(1);
  await fits();
  await pick('tests').selectOption('dates');
  await page.locator('#panel-tests').getByLabel('מתאריך').fill('2001-01-01');
  await page.locator('#panel-tests').getByLabel('עד תאריך').fill('2001-12-31');
  await expect(page.locator('#panel-tests')).toContainText('אין מה להציג בתאריכים האלה.');
  await fits();

  await openTab(page, 'files');
  await pick('files').selectOption('7');
  // The new file of the mock course stays; the old one and the undated one do not.
  await expect(rows('files').filter({ hasText: 'קובץ 1' })).toHaveCount(1);
  await expect(rows('files').filter({ hasText: /קובץ [23]/ })).toHaveCount(0);
  // The star keeps the focus: the pack's own row is in the hidden list.
  const star = rows('files').getByRole('button', { name: 'בערכת הלימוד: קובץ 1' });
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toBeFocused();
  await fits();

  await openTab(page, 'week');
  await pick('week').selectOption('7');
  // The lesson in 20 days is out; the mock's Zoom meeting may be in.
  await expect(page.locator('#panel-week .sem li', { hasText: '101' })).toHaveCount(1);
  await fits();

  // Each tab kept its own choice, and the numbers of the tabs never moved.
  await openTab(page, 'tasks');
  await expect(pick('tasks')).toHaveValue('dates');
  expect(await page.locator('.tabs').innerText()).toBe(numbers);
  await page.reload();
  await expect(pick('tasks')).toHaveValue('all');
  yedion.close();
});

test('courses are cards in four tabs: they answer closed, and keep what was typed', async ({
  moodle,
}, info) => {
  const yedion = await startYedion();
  const extension = await start(info.outputPath('profile'), yedion.port);
  const { context, worker } = extension;
  await configure(extension, moodle.url);
  await worker.evaluate((data) => chrome.storage.local.set(data), tabsData(moodle.url));
  const page = await context.newPage();
  // The saved data is the whole story: no refresh changes it.
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
  const card = (tab: string, id: number) =>
    page.locator(`#panel-${tab} .course-card[data-course="${id}"]`);
  const press = (tab: string, id: number) => card(tab, id).locator('summary').click();

  // Closed, the card of the late work says so, and the top card's mark leads to it.
  await expect(card('tasks', 2).locator('summary .pill.bad')).toBeVisible();
  await expect(page.locator('#panel-tasks details[open]')).toHaveCount(0);
  await expect(page.locator('#panel-tasks .colhead')).toBeHidden();
  await page.locator('.now a.late').click();
  await expect(card('tasks', 2).locator('details')).toHaveAttribute('open');
  await expect(card('tasks', 2).locator('summary')).toBeFocused();
  await expect(page.locator('#panel-tasks details[open]')).toHaveCount(1);
  await expect(page.locator('#panel-tasks .colhead')).toBeVisible();
  expect(page.url()).toMatch(/#tasks$/);
  const tabs = (await page.locator('.tabs').boundingBox())!;
  const summary = (await card('tasks', 2).locator('summary').boundingBox())!;
  expect(summary.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);

  await openTab(page, 'posts');
  await expect(card('posts', 1).locator('summary')).toContainText('הודעות');
  await press('posts', 1);
  await expect(card('posts', 1).locator('.row').first()).toBeVisible();
  await page.locator('.chip[href="#posts/help"]').click();
  // Both lecturer buttons are in sight on every closed card.
  await expect(card('posts', 2).locator('details[open]')).toHaveCount(0);
  await expect(card('posts', 2).getByRole('button', { name: /בקשת שעת קבלה/ })).toBeVisible();
  await expect(card('posts', 2).getByRole('button', { name: /מייל למרצה/ })).toBeVisible();

  await openTab(page, 'tests');
  await press('tests', 2);
  await card('tests', 2).locator('.score-open').click();
  const number = card('tests', 2).locator('form.score-form input[inputmode]');
  await number.fill('072');
  await press('tests', 2);
  await expect(number).toBeHidden();
  await press('tests', 2);
  await expect(number).toHaveValue('072');

  await openTab(page, 'files');
  await press('files', 1);
  await card('files', 1).locator('.sect .star').first().click();
  await card('files', 1)
    .getByRole('button', { name: /^הוספת הערה/ })
    .click();
  const note = card('files', 1).locator('textarea');
  await note.fill('לקרוא שוב');
  await press('files', 1);
  await expect(note).toBeHidden();
  await openTab(page, 'tasks');
  await openTab(page, 'files');
  await press('files', 1);
  await expect(note).toHaveValue('לקרוא שוב');

  await page.setViewportSize({ width: 400, height: 700 });
  for (const tab of ['tasks', 'posts', 'tests', 'files'] as const) {
    await openTab(page, tab);
    await expect.poll(() => fitsWidth(page), tab).toBe(true);
  }
  yedion.close();
});

test(`the exam calendar: each exam on its day, and a press opens its course`, async ({
  moodle,
}, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const examStart = Date.now() + 9 * 86_400_000;
  await worker.evaluate((start) => {
    const exam = { type: 'מבחן סופי', sitting: 'א', room: '', timed: true };
    return chrome.storage.local.set({
      exams: { readAt: Date.now(), items: [{ ...exam, course: 'קורס לדוגמה 1', start }] },
    });
  }, examStart);
  // A test that only a message announces.
  const toldDay = israelDate(examStart + 86_400_000, 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  moodle.state.extraPost = `בוחן 2 נדחה ל-${toldDay}`;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#week`);
  await page.locator('.chip[href="#week/exams"]').click();
  const tile = page.locator('#panel-week .cal a.exam:not(.told)');
  await expect(tile).toHaveAttribute('href', '#tests/exams/101');
  await expect(page.locator('#panel-week .cal a.exam.told')).toHaveAttribute(
    'href',
    `${moodle.url}/mod/forum/discuss.php?d=7357`,
  );
  // Sunday is the first column, on the right.
  const weekday = (israelDay(examStart) + 4) % 7;
  const head = (await page.locator('.cal-head span').nth(weekday).boundingBox())!;
  const box = (await tile.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - (head.x + head.width / 2))).toBeLessThan(2);
  await expect(page.locator('.cal .long').first()).toBeHidden();

  await tile.click();
  await expect(page.locator('#panel-tests [data-course="101"] details')).toHaveAttribute(
    'open',
    '',
  );
  await page.goBack();
  await expect(page).toHaveURL(/#week\/exams$/);
  await expect(tile).toBeVisible();

  await page.setViewportSize({ width: 400, height: 700 });
  await expect(page.locator('.cal-head')).toBeHidden();
  await expect(page.locator('.cal > li:visible')).toHaveCount(2);
  await expect(page.locator('.cal > li:visible .long').first()).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await page.reload();
  await expect(tile).toBeVisible();
  await expect(page.locator('.chip[href="#week/exams"]')).toHaveAttribute('aria-current', 'true');
  expect(moodle.state.postReads).toBe(0);
});

test('recordings: read only in their tab, one request at a time, links only', async ({
  moodle,
}, info) => {
  const extension = await start(info.outputPath('profile'));
  await configure(extension, moodle.url);
  await login(extension.context, moodle.url);
  const page = await extension.context.newPage();
  await page.setViewportSize({ width: 1100, height: 700 });
  const url = `chrome-extension://${extension.id}/dashboard.html`;
  await page.goto(url);
  await expect(page.locator('#panel-tasks .course-card').first()).toBeAttached();
  await expect(page.locator('.tabs a')).toHaveCount(7);
  expect(moodle.state.videoReads).toEqual([]);

  await openTab(page, 'recordings');
  const panel = page.locator('#panel-recordings');
  const card = (id: number) => panel.locator(`.course-card[data-course="${id}"]`);
  await expect(panel.locator('.read-line')).toContainText('נקרא מ-Moodle');
  await expect(card(101)).toContainText('4 הקלטות');
  await expect(card(102)).toContainText('אין הקלטות');
  await expect(card(103)).toContainText('לא נטען');
  await expect(card(103)).not.toContainText('אין הקלטות');
  await expect(panel.locator('.notice')).toContainText('דף ההקלטות ב-Moodle השתנה');
  await expect(panel).not.toContainText(/רק קול|OWNER-NAME/);
  expect(moodle.state.videoReads.filter((r) => r.startsWith('101:'))).toEqual(['101:0', '101:1']);
  const asked = moodle.state.videoReads.length;
  expect(moodle.state.videoMost).toBe(1);

  // Leaving and coming back reads nothing again.
  await openTab(page, 'tasks');
  await openTab(page, 'recordings');
  expect(moodle.state.videoReads).toHaveLength(asked);

  await card(101).locator('summary').click();
  await expect(card(101).locator('.row')).toHaveCount(4);
  const pair = card(101).locator('.row').first().locator('a');
  await expect(pair).toHaveText(['מסך משותף', 'תצוגת דובר']);
  await expect(pair.first()).toHaveAttribute(
    'href',
    `${moodle.url}/blocks/video/viewvideo.php?id=1&courseid=101&type=2`,
  );
  await shootWidths(page, info, 'recordings', [1100, 400, 320]);

  // A reload keeps the tab, and reads the list again.
  await page.reload();
  await expect(page.locator('#panel-recordings')).toBeVisible();
  await expect(card(101)).toContainText('4 הקלטות');
  expect(moodle.state.videoViews).toBe(0);
});

test('own tasks: add, edit, tick and delete, with no request to Moodle', async ({
  moodle,
}, info) => {
  test.slow();
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const page = await extension.context.newPage();
  await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
  const tasks = page.locator('#panel-tasks');
  await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
  await expect(tasks.locator('.course-card').first()).toBeVisible();
  await expect.poll(() => badge(extension)).not.toBeUndefined();
  const before = Number(await badge(extension));

  const soon = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await tasks.getByRole('button', { name: 'הוספת משימה' }).click();
  const form = tasks.locator('.own-form');
  await form.getByLabel('מה צריך לעשות').fill('לקרוא פרק 3');
  await form.getByLabel('קורס').selectOption({ index: 1 });
  await form.getByLabel('תאריך').fill(soon);
  await form.getByRole('button', { name: 'שמירה' }).click();
  const row = tasks.locator('.row').filter({ hasText: 'לקרוא פרק 3' });
  await expect(row.getByRole('button', { name: /^עריכה/ })).toBeFocused();
  await expect(row).toContainText('משימה שלי');
  await expect.poll(async () => Number(await badge(extension))).toBe(before + 1);
  const popup = await openPage(extension, 'popup');
  await expect(popup.locator('.item').filter({ hasText: 'לקרוא פרק 3' })).toContainText(
    'משימה שלי',
  );
  await popup.close();

  await page.reload();
  await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
  await openCards(page);
  await expect(row).toBeVisible();
  // Nothing from here asks Moodle: each page load above did its own refresh.
  const calls = moodle.state.calls.length;
  await row.getByRole('button', { name: /^עריכה/ }).click();
  await form.getByLabel('מה צריך לעשות').fill('לקרוא פרק 4');
  await form.getByRole('button', { name: 'שמירה' }).click();
  const edited = tasks.locator('.row').filter({ hasText: 'לקרוא פרק 4' });
  await expect(edited).toBeVisible();
  await edited.getByRole('checkbox').check();
  await expect(edited).toContainText('בוצעה');
  await expect.poll(async () => Number(await badge(extension))).toBe(before);
  await edited.getByRole('checkbox').uncheck();
  await expect.poll(async () => Number(await badge(extension))).toBe(before + 1);
  expect(moodle.state.calls.length).toBe(calls);

  // A refresh keeps the task and what is being typed.
  await edited.getByRole('button', { name: /^עריכה/ }).click();
  await form.getByLabel('מה צריך לעשות').fill('טקסט שלא נשמר');
  await page.getByRole('button', { name: 'רענון' }).click();
  await expect.poll(() => moodle.state.calls.length).toBeGreaterThan(calls);
  await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
  await expect(form.getByLabel('מה צריך לעשות')).toHaveValue('טקסט שלא נשמר');
  await form.getByRole('button', { name: 'מחיקה' }).click();
  await expect(form.getByRole('button', { name: 'ביטול' })).toBeFocused();
  await form.getByRole('button', { name: 'מחיקה' }).click();
  await expect(edited).toHaveCount(0);
  await expect(tasks.getByRole('button', { name: 'הוספת משימה' })).toBeFocused();
  await expect.poll(async () => Number(await badge(extension))).toBe(before);
});

type Moodle = Awaited<ReturnType<typeof startMoodle>>;

const report = { name: 'עבודה "סופית".pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') };

/** The dashboard with one assignment that can be handed in from the mock. */
async function handInPage(moodle: Moodle, info: TestInfo, hours = 48) {
  const url = `${moodle.url}/mod/assign/view.php?id=${HAND_CMID}`;
  moodle.state.events = [{ ...assignment(9001, hours), url, activityname: 'מטלה להגשה' }];
  const extension = await start(info.outputPath('profile'));
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const open = async () => {
    const page = await extension.context.newPage();
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
    await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
    await openCards(page);
    const tasks = page.locator('#panel-tasks');
    const row = tasks.locator('.row').filter({ hasText: 'מטלה להגשה' });
    return {
      page,
      tasks,
      row,
      panel: row.locator('.hand-in'),
      button: row.getByRole('button', { name: 'הגשה: מטלה להגשה' }),
      file: row.locator('.drop input'),
      send: row.getByRole('button', { name: 'הגשת הקובץ' }),
    };
  };
  return { extension, open, ...(await open()) };
}

test('handing in: one press sends once, and "handed in" comes from Moodle', async ({
  moodle,
}, info) => {
  test.slow();
  const { hand } = moodle.state;
  const { page, tasks, row, panel, button, file, send } = await handInPage(moodle, info);
  // Nothing is asked about the task before the button is pressed.
  expect(hand.reads).toEqual([]);
  await tasks.getByRole('button', { name: 'הוספת משימה' }).click();
  const own = tasks.locator('.own-form');
  await own.getByLabel('מה צריך לעשות').fill('לקרוא פרק 3');
  await own.getByLabel('קורס').selectOption({ index: 1 });
  await own.getByLabel('תאריך').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  await own.getByRole('button', { name: 'שמירה' }).click();
  const mine = tasks.locator('.row').filter({ hasText: 'לקרוא פרק 3' });
  await expect(mine).toHaveCount(1);
  await openCards(page);
  await expect(mine.getByRole('button', { name: /^הגשה/ })).toHaveCount(0);

  await button.click();
  await expect(panel.locator('h3')).toBeFocused();
  await expect(panel).toContainText('קובץ אחד, עד 1 MB.');
  await expect(panel).toContainText('סוגים: PDF, DOCX');
  await expect(send).toHaveCount(0);
  // A dropped file ignores `accept`: it is checked again.
  await file.setInputFiles({ ...report, name: 'work.pages' });
  await expect(panel.locator('.field-error')).toHaveText(
    'המטלה לא מקבלת קבצים מסוג \u2068PAGES\u2069.',
  );
  await expect(file).toHaveAttribute('aria-invalid', 'true');
  await expect(send).toHaveCount(0);
  await file.setInputFiles({ ...report, buffer: Buffer.alloc(1_048_577) });
  await expect(panel.locator('.field-error')).toHaveText('הקובץ גדול מדי: \u20681.1 MB\u2069.');
  await file.setInputFiles(report);
  await expect(panel).toContainText('הקובץ יוגש למטלה "מטלה להגשה"');
  // No second thing that looks like handing in; closing brings it back, with the focus.
  await expect(button).toHaveCount(0);
  await panel.getByRole('button', { name: 'ביטול' }).click();
  await expect(button).toBeFocused();
  await button.click();
  await file.setInputFiles(report);
  expect(hand.uploads + hand.saves.length).toBe(0);

  const calls = moodle.state.calls.length;
  // The student's own task is due first, so it goes before the card can name the next one.
  await mine.getByRole('checkbox').check();
  const card = page.locator('.now .tile.task');
  await expect(card).toContainText('מטלה להגשה');
  let saved!: () => void;
  hand.holdSave = new Promise((resolve) => (saved = resolve));
  // Two presses before the panel is drawn again, which a slow double click never is.
  await send.evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect.poll(() => hand.saves.length).toBe(1);
  // As on Moodle: the list drops it once it is handed in.
  moodle.state.events = [];
  saved();
  await expect(panel).toContainText('הוגש לפי Moodle: עבודה סופית.pdf');
  await expect(row.locator('.pill.ok')).toHaveText('הוגש');
  await expect(button).toHaveCount(0);
  expect(hand.uploads).toBe(1);
  expect(hand.saves).toHaveLength(1);
  const sent = new URLSearchParams(hand.saves[0]);
  expect(sent.get('action')).toBe('savesubmission');
  expect(sent.get('files_filemanager')).toBe(String(hand.draft));
  expect(sent.get('submitbutton')).toBe('שמירת שינויים');
  expect(sent.has('cancel')).toBe(false);
  // Read again at the press, and the result after the save.
  expect(hand.reads).toEqual(['view', 'edit', 'view', 'edit', 'view', 'edit', 'view']);
  // One quiet refresh, which no longer lists the task: the row stays until the tab is left.
  await expect(card).not.toContainText('מטלה להגשה');
  await expect.poll(() => moodle.state.calls.length).toBeGreaterThan(calls);
  await page.getByRole('button', { name: 'רענון' }).click();
  await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
  await expect(row.locator('.pill.ok')).toBeVisible();
  await openTab(page, 'posts');
  await openTab(page, 'tasks');
  await expect(panel).toHaveCount(0);

  await page.reload();
  await expect(page.locator('header .refresh')).toHaveAttribute('aria-disabled', 'false');
  expect(hand.saves).toHaveLength(1);
});

test('handing in: a lost answer is "not known", and is never sent again', async ({
  moodle,
}, info) => {
  const { hand } = moodle.state;
  hand.lose = true;
  const { row, panel, button, file, send } = await handInPage(moodle, info);
  await button.click();
  await file.setInputFiles(report);
  await send.click();
  await expect(panel).toContainText('לא ידוע אם הקובץ הוגש.');
  // Still not known to be handed in: the time left stays beside the mark.
  await expect(row.locator('.pill.warn')).toContainText(['47 שעות', 'לא ידוע אם הוגש']);
  await expect(panel.getByRole('button', { name: 'ניסיון נוסף' })).toHaveCount(0);
  await expect(send).toHaveCount(0);
  await expect(button).toHaveCount(0);
  expect(hand.saves).toHaveLength(1);

  hand.lose = false;
  await panel.getByRole('button', { name: 'בדיקה חוזרת' }).click();
  await expect(panel).toContainText('הוגש לפי Moodle');
  expect(hand.saves).toHaveLength(1);
});

test('handing in: a refusal, a cancel and a logout send no save', async ({ moodle }, info) => {
  test.slow();
  const { hand } = moodle.state;
  const { page, panel, button, file, send } = await handInPage(moodle, info);
  await button.click();
  await file.setInputFiles(report);

  hand.refuse = 'אין <b>מקום</b>';
  await send.click();
  await expect(panel).toContainText('Moodle לא קיבל את הקובץ. לא הוגש כלום.');
  await expect(panel).toContainText('התשובה של Moodle: אין מקום');
  hand.refuse = '';
  await panel.getByRole('button', { name: 'ניסיון נוסף' }).click();
  await expect(send).toBeVisible();
  expect(hand.uploads).toBe(1);

  hand.cut = true;
  await send.click();
  await expect(panel).toContainText('ההעלאה נקטעה. לא הוגש כלום.');
  hand.cut = false;
  await panel.getByRole('button', { name: 'ניסיון נוסף' }).click();
  hand.uploads = 1;

  let release!: () => void;
  hand.holdUpload = new Promise((resolve) => (release = resolve));
  await send.click();
  await expect.poll(() => hand.uploads).toBe(2);
  await expect(panel).toContainText('מעלים את הקובץ:');
  // Leaving the page now asks first.
  expect(
    await page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true }))),
  ).toBe(true);
  await panel.getByRole('button', { name: 'ביטול' }).click();
  await expect(panel).toContainText('ההעלאה בוטלה. לא הוגש כלום.');
  await expect(file).toBeFocused();
  release();
  hand.holdUpload = undefined;

  hand.loggedOut = true;
  await send.click();
  await expect(panel).toContainText('לא הוגש כלום, והקובץ עדיין נבחר כאן.');
  hand.loggedOut = false;
  await panel.getByRole('button', { name: 'המשך' }).click();
  await expect(send).toBeVisible();

  hand.broken = true;
  await send.click();
  await expect(panel).toContainText('לא ניתן היה לקרוא את המטלה. לא הוגש כלום.');
  await expect(page.locator('.hand-status')).toHaveText(
    'לא ניתן היה לקרוא את המטלה. לא הוגש כלום.',
  );
  await expect(panel.getByRole('button', { name: 'ביטול' })).toBeVisible();
  hand.broken = false;
  await panel.getByRole('button', { name: 'ניסיון נוסף' }).click();

  // Handed in meanwhile from somewhere else.
  hand.view = { state: 'submitted', file: 'other.pdf', button: '' };
  const before = moodle.state.calls.filter(
    (c) => c === 'core_calendar_get_action_events_by_timesort',
  ).length;
  await send.click();
  await expect(panel).toContainText('כבר יש הגשה למטלה הזו, והקובץ שנבחר כאן לא נשלח.');
  await expect(panel).not.toContainText('לא הוגש כלום');
  // The list is read again, once.
  const listReads = () =>
    moodle.state.calls.filter((c) => c === 'core_calendar_get_action_events_by_timesort').length;
  await expect.poll(listReads).toBe(before + 1);
  expect(hand.uploads).toBe(2);
  expect(hand.saves).toEqual([]);
});

test('handing in: late at the press waits for a new one, and two tabs send once', async ({
  moodle,
}, info) => {
  test.slow();
  const { hand } = moodle.state;
  const first = await handInPage(moodle, info, 1);
  await first.button.click();
  await first.file.setInputFiles(report);
  await expect(first.panel).not.toContainText('המועד עבר');
  // Two hours pass without the panel being drawn again.
  await first.page.evaluate(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 7_200_000;
  });
  await first.send.click();
  await expect(first.panel).toContainText('המועד עבר בינתיים, ולכן עדיין לא נשלח כלום.');
  await expect(first.page.locator('#panel-tasks')).toContainText('באיחור');
  await expect(first.send).toBeVisible();
  expect(hand.uploads).toBe(0);

  const second = await first.open();
  await second.button.click();
  await second.file.setInputFiles(report);
  let release!: () => void;
  hand.holdUpload = new Promise((resolve) => (release = resolve));
  await first.send.click();
  await expect.poll(() => hand.uploads).toBe(1);
  await second.send.click();
  await expect(second.panel).toContainText('בלשונית אחרת');
  release();
  await expect(first.panel).toContainText('הוגש לפי Moodle');
  expect(hand.uploads).toBe(1);
  expect(hand.saves).toHaveLength(1);
});

test('handing in: what is not a plain file task leads to Moodle', async ({ moodle }, info) => {
  const { hand } = moodle.state;
  const { panel, button, file } = await handInPage(moodle, info);
  const link = panel.getByRole('link', { name: 'פתיחת המטלה ב-Moodle' });
  hand.view = { row: '<tr><th>מגבלת זמן</th><td>שעה</td></tr>', button: 'התחלת המטלה' };
  await button.click();
  await expect(panel).toContainText('למטלה הזו יש זמן מוגבל.');
  await expect(link).toHaveAttribute('href', `${moodle.url}/mod/assign/view.php?id=${HAND_CMID}`);
  // The form of a timed task is not even opened: that starts its clock.
  expect(hand.reads).toEqual(['view']);
  await panel.getByRole('button', { name: 'סגירה' }).click();
  await expect(button).toBeFocused();

  hand.view = {};
  hand.edit = { noFile: true, extra: '<textarea name="onlinetext_editor[text]"></textarea>' };
  await button.click();
  await expect(panel).toContainText('במטלה הזו כותבים טקסט, בלי קובץ.');
  await expect(file).toHaveCount(0);
  expect(hand.uploads + hand.saves.length).toBe(0);
});

test("handing in: Moodle's questions are answered here, and its own choice is ignored", async ({
  moodle,
}, info) => {
  const { hand } = moodle.state;
  hand.edit = { extra: QUESTIONS };
  const { panel, button, file, send } = await handInPage(moodle, info);
  await button.click();
  // Seen before a file is chosen, and nothing chosen in them.
  const ai = panel.getByRole('group', { name: 'האם נעשה שימוש בכלי AI?' });
  await expect(ai).toBeVisible();
  await expect(ai.locator('input:checked')).toHaveCount(0);
  await expect(panel.getByLabel('שם מלא')).toHaveValue('סטודנט {לדוגמה} "x" \\');
  await file.setInputFiles(report);
  await expect(panel).toContainText('התשובות שלמעלה יישלחו ל-Moodle בשמך.');

  await send.click();
  await expect(panel.getByRole('status')).toHaveText('לא נשלח כלום. חסרות תשובות.');
  await expect(panel).toContainText('צריך לבחור תשובה.');
  await expect(ai.getByLabel('כן')).toBeFocused();
  expect(hand.uploads + hand.saves.length).toBe(0);
  expect(hand.reads).toEqual(['view', 'edit']);

  await ai.getByLabel('לא').check();
  await expect(panel).not.toContainText('צריך לבחור תשובה.');
  // With an answer, Escape does not throw the panel away.
  await ai.getByLabel('לא').press('Escape');
  await expect(panel).toBeVisible();
  // Another question at the second reading: nothing is uploaded, and the same answers stay.
  hand.edit = {
    extra: QUESTIONS + fitem('note', 'הערה', '<input type="text" name="note" id="id_note">'),
  };
  await send.click();
  await expect(panel).toContainText('השאלות ב-Moodle השתנו. לא הוגש כלום, וצריך לענות שוב.');
  expect(hand.uploads + hand.saves.length).toBe(0);
  await expect(ai.getByLabel('לא')).toBeChecked();
  await expect(panel.getByLabel('הערה')).toBeVisible();
  hand.edit = { extra: QUESTIONS };
  await send.click();
  await expect(panel).toContainText('השאלות ב-Moodle השתנו.');
  await send.click();
  await expect(panel).toContainText('הוגש לפי Moodle');
  expect(hand.saves).toHaveLength(1);
  const sent = new URLSearchParams(hand.saves[0]);
  expect(sent.getAll('aiused')).toEqual(['0']);
  expect(sent.getAll('fullname')).toEqual(['סטודנט {לדוגמה} "x" \\']);
});

// Chrome keeps the connection of a redirect that is not followed, and it has six for a site.
test('redirected requests do not use up the connections to Moodle', async ({ moodle }, info) => {
  const { hand } = moodle.state;
  const { panel, button } = await handInPage(moodle, info);
  hand.loggedOut = true;
  await button.click();
  for (let i = 0; i < 8; i++) {
    await expect.poll(() => hand.reads.length).toBe(i + 1);
    await panel.getByRole('button', { name: 'המשך' }).click();
  }
  await expect(panel).toContainText('להתחבר ל-Moodle');
  hand.loggedOut = false;
  await panel.getByRole('button', { name: 'המשך' }).click();
  await expect(panel.locator('h3')).toContainText('עדיין לא הוגש');
});

test('a recording is saved through the video page, with its name', async ({ moodle }, info) => {
  test.slow();
  const videos = await startVideos();
  const extension = await start(info.outputPath('profile'), 1, [], 'he', videos.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const downloads: { name: string; size: Promise<number> }[] = [];
  context.on('page', (page) =>
    page.on('download', (download) =>
      downloads.push({
        name: download.suggestedFilename(),
        size: download.path().then((path) => statSync(path).size),
      }),
    ),
  );

  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1440, height: 900 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#recordings`);
  const card = dashboard.locator('#panel-recordings [data-course="101"]');
  await card.locator('summary').click();
  const rows = card.locator('.row');
  const pair = rows.first().getByRole('button', { name: /^הורדה/ });
  const status = card.locator('.video-job [role="status"]');
  const clean = async () => {
    await expect
      .poll(() => worker.evaluate(() => chrome.declarativeNetRequest.getSessionRules()))
      .toEqual([]);
    await expect
      .poll(() => context.pages().filter((p) => p.url().includes('viewvideo')))
      .toEqual([]);
  };
  const shot = async (name: string) => {
    for (const [width, scheme] of [
      [1440, 'light'],
      [1440, 'dark'],
      [400, 'light'],
    ] as const) {
      await dashboard.setViewportSize({ width, height: 900 });
      await dashboard.emulateMedia({ colorScheme: scheme });
      await rows.first().evaluate((r) => r.scrollIntoView({ block: 'center' }));
      expect(await fitsWidth(dashboard)).toBe(true);
      await dashboard.screenshot({ path: info.outputPath(`video-${name}-${width}-${scheme}.png`) });
    }
    await dashboard.setViewportSize({ width: 1440, height: 900 });
    await dashboard.emulateMedia({ colorScheme: 'light' });
  };
  await expect(pair).toBeVisible();
  await shot('card');

  // Access that is not there yet, and refused. The test build has it, so Chrome is pretended.
  await dashboard.evaluate(() => {
    const { contains, request } = chrome.permissions;
    Object.assign(window, { real: { contains, request } });
    chrome.permissions.contains = (async () => false) as typeof contains;
    chrome.permissions.request = (async () => false) as typeof request;
  });
  await pair.click();
  await expect(card.locator('.video-job')).toContainText('colmanstreaming.openapp.co.il');
  await shot('access');
  await card.getByRole('button', { name: 'המשך' }).click();
  await expect(status).toContainText('ההרשאה לא אושרה');
  expect(moodle.state.videoViews).toBe(0);
  await dashboard.evaluate(() =>
    Object.assign(chrome.permissions, (window as unknown as { real: object }).real),
  );

  // Two views: the panel, then a slow file, pressed twice.
  await pair.click();
  await expect(card.getByLabel('איכות')).toBeFocused();
  await expect(card.getByLabel('תצוגה')).toBeVisible();
  videos.state.slow = true;
  // In one go: the second press comes while the first still runs.
  await card.evaluate((el) => {
    el.querySelector<HTMLButtonElement>('.video-job .primary')!.click();
    el.querySelector<HTMLButtonElement>('.row button')!.click();
  });
  await expect(status).toContainText('Chrome אמור להתחיל להוריד');
  // The tab is gone while the file is still coming.
  await clean();
  await shot('started');
  expect(moodle.state.videoViews).toBe(1);
  await expect.poll(() => downloads.length).toBe(1);
  expect(downloads[0]!.name).toMatch(/^.+ - \d{4}-\d\d-\d\d - מסך משותף\.mp4$/);
  expect(await downloads[0]!.size).toBe(VIDEO_SIZE);
  // The page's own request: Moodle's referer, and no origin added.
  expect(videos.state.requests).toEqual([
    {
      path: '/videos/lesson.mp4',
      referer: `${moodle.url.replace(/:\d+$/, '')}:${new URL(moodle.url).port}/`,
      origin: undefined,
    },
  ]);
  videos.state.slow = false;

  // One view starts at once.
  const press = async (words: string) => {
    await rows
      .nth(1)
      .getByRole('button', { name: /^הורדה/ })
      .click();
    await card.getByRole('button', { name: 'התחלת ההורדה' }).click();
    await expect(card.locator('.video-job [role="status"]')).toContainText(words);
    await clean();
  };
  moodle.state.videoSrc = '';
  await press('לא נמצא בדף קובץ וידאו');
  moodle.state.videoSrc = 'https://mock.colman.ac.il/lesson.mp4';
  await press('לא נמצא בדף קובץ וידאו');
  moodle.state.videoSrc = 'https://colmanstreaming.openapp.co.il/videos/lesson.mp4';
  videos.state.cut = true;
  await press('ההורדה לא התחילה');
  await rows.nth(1).evaluate((r) => r.scrollIntoView({ block: 'center' }));
  await shot('failed');
  videos.state.cut = false;
  await context.clearCookies();
  await press('דף הסרטון לא נפתח');
  expect(downloads).toHaveLength(1);
  videos.close();
});

test('the smaller copy and the sound are made in the video tab', async ({ moodle }, info) => {
  test.setTimeout(120_000);
  const videos = await startVideos();
  const extension = await start(info.outputPath('profile'), 1, [], 'he', videos.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const maker = await context.newPage();
  await maker.goto(`${moodle.url}/login`);
  const source = await makeVideo(maker, { seconds: 30 });
  const silent = await makeVideo(maker, { seconds: 2, silent: true });
  const original = await readVideo(maker, source);
  // As if a second dashboard were making a copy too: that must not hold these up.
  await maker.evaluate(
    () => void navigator.locks.request('videoJob', { mode: 'shared' }, () => new Promise(() => {})),
  );
  const long = padded(source, 201_000_000);

  const downloads: { name: string; path: Promise<string> }[] = [];
  context.on('page', (page) =>
    page.on('download', (download) =>
      downloads.push({ name: download.suggestedFilename(), path: download.path() }),
    ),
  );
  const dashboard = await context.newPage();
  await dashboard.setViewportSize({ width: 1440, height: 900 });
  await dashboard.goto(`chrome-extension://${extension.id}/dashboard.html#recordings`);
  const card = dashboard.locator('#panel-recordings [data-course="101"]');
  await card.locator('summary').click();
  const rows = card.locator('.row');
  const bar = dashboard.locator('.job-bar');
  const panel = card.locator('.video-job');
  const tabs = () => context.pages().filter((p) => p.url().includes('viewvideo'));
  const clean = async () => {
    await expect
      .poll(() => worker.evaluate(() => chrome.declarativeNetRequest.getSessionRules()), {
        timeout: 15_000,
      })
      .toEqual([]);
    await expect.poll(() => tabs().length, { timeout: 15_000 }).toBe(0);
  };
  const shot = async (name: string, all = false) => {
    const sizes = [
      [1440, 'light'],
      [1440, 'dark'],
      [400, 'light'],
    ] as const;
    for (const [width, colorScheme] of all ? sizes : sizes.slice(0, 1)) {
      await dashboard.setViewportSize({ width, height: 900 });
      await dashboard.emulateMedia({ colorScheme });
      expect(await fitsWidth(dashboard)).toBe(true);
      await dashboard.screenshot({
        path: info.outputPath(`small-${name}-${width}-${colorScheme}.png`),
      });
    }
    await dashboard.setViewportSize({ width: 1440, height: 900 });
    await dashboard.emulateMedia({ colorScheme: 'light' });
  };
  const open = async (row: number, quality: string) => {
    await rows
      .nth(row)
      .getByRole('button', { name: /^הורדה/ })
      .click();
    await panel.getByLabel('איכות').selectOption({ label: quality });
  };
  const begin = () => panel.getByRole('button', { name: 'התחלת ההורדה' }).click();
  const run = async (quality: string) => {
    await open(1, quality);
    await begin();
  };
  const SMALL = 'מוקטן, עד \u200e200 MB';

  // The panel, with one view and with two.
  for (const [row, name] of [
    [1, 'panel-one'],
    [0, 'panel-two'],
  ] as const) {
    await open(row, SMALL);
    for (const width of [1440, 400]) {
      await dashboard.setViewportSize({ width, height: 900 });
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await dashboard.screenshot({ path: info.outputPath(`small-${name}-${width}-light.png`) });
    }
    await dashboard.setViewportSize({ width: 1440, height: 900 });
    await panel.getByRole('button', { name: 'ביטול' }).click();
  }

  // Already small: the file as it is.
  videos.state.file = source;
  await run(SMALL);
  await expect(bar).toContainText('ההקלטה כבר קטנה');
  await clean();
  await expect.poll(() => downloads.length).toBe(1);
  expect(downloads[0]!.name).not.toContain('מוקטן');
  expect(readFileSync(await downloads[0]!.path).equals(source)).toBe(true);
  await shot('already');

  // The smaller copy. Parts come slowly, so that the bar can be seen.
  videos.state.file = long;
  videos.state.delay = 700;
  videos.state.requests.length = 0;
  await run(SMALL);
  await expect(bar.locator('> div[tabindex]')).toBeFocused();
  expect(
    await dashboard.evaluate(
      () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  await shot('reading');
  // Another one waits, and so says the panel.
  await open(1, 'רק קול');
  await expect(panel).toContainText('אפשר להתחיל רק אחרי');
  await panel.getByRole('button', { name: 'ביטול' }).click();
  await dashboard.locator('nav a[href="#tasks"]').click();
  // The list itself is there too, once the tab has faded in.
  await expect(dashboard.locator('#panel-tasks .course-card').first()).toBeVisible();
  await expect
    .poll(() =>
      dashboard.locator('#panel-tasks').evaluate((x) => x.getAnimations({ subtree: true }).length),
    )
    .toBe(0);
  await shot('other-tab');
  await dashboard.locator('nav a[href="#recordings"]').click();
  videos.state.delay = 0;
  await expect(bar).toContainText('הסרטון המוקטן מוכן', { timeout: 60_000 });
  await shot('done', true);
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads[1]!.name).toMatch(/ - מוקטן\.mp4$/);
  const small = readFileSync(await downloads[1]!.path);
  expect(small.length).toBeLessThan(long.length);
  const copy = await readVideo(maker, small);
  expect(Math.abs(copy.seconds - original.seconds)).toBeLessThan(0.5);
  expect(copy.video!.width).toBe(original.video!.width);
  expect(copy.video!.fps).toBeLessThan(11);
  // The sound as it was: every packet, byte for byte.
  expect(copy.audio).toEqual(original.audio);
  // The page's own requests.
  expect(new Set(videos.state.requests.map((r) => r.referer))).toEqual(new Set([`${moodle.url}/`]));
  await clean();
  await bar.getByRole('button', { name: 'סגירה' }).click();
  await expect(bar).toHaveCount(0);
  await expect(rows.nth(1).getByRole('button', { name: /^הורדה/ })).toBeFocused();

  // Only the sound.
  await run('רק קול');
  await expect(bar).toContainText('קובץ הקול מוכן', { timeout: 30_000 });
  await expect.poll(() => downloads.length).toBe(3);
  expect(downloads[2]!.name).toMatch(/\.m4a$/);
  const sound = await readVideo(maker, readFileSync(await downloads[2]!.path));
  expect(sound.video).toBeNull();
  expect(sound.audio).toEqual(original.audio);
  await clean();

  videos.state.file = silent;
  await run('רק קול');
  await expect(bar).toContainText('לא נמצא בסרטון קול');
  await clean();

  // Cancelled: nothing more is read, and nothing is saved.
  videos.state.file = long;
  videos.state.delay = 1500;
  await run(SMALL);
  await expect.poll(() => tabs().length).toBe(1);
  await expect.poll(() => videos.state.requests.at(-1)?.path).toBeTruthy();
  await dashboard.waitForTimeout(2500);
  await bar.getByRole('button', { name: 'ביטול' }).click();
  await expect(bar).toContainText('הפעולה בוטלה');
  await clean();
  const asked = videos.state.requests.length;
  await dashboard.waitForTimeout(2500);
  expect(videos.state.requests.length).toBe(asked);
  await shot('cancelled');

  // The Moodle tab closed by the student.
  await run(SMALL);
  await dashboard.waitForTimeout(2500);
  await tabs()[0]!.close();
  await expect(bar).toContainText('לשונית Moodle נסגרה');
  await clean();
  await shot('closed');

  // The dashboard closed: the tab and the rule go.
  const other = await context.newPage();
  await other.goto(`chrome-extension://${extension.id}/dashboard.html#recordings`);
  await other.locator('#panel-recordings [data-course="101"] summary').click();
  await other
    .locator('#panel-recordings [data-course="101"] .row')
    .nth(1)
    .getByRole('button', { name: /^הורדה/ })
    .click();
  await other.getByLabel('איכות').selectOption({ label: SMALL });
  await other.getByRole('button', { name: 'התחלת ההורדה' }).click();
  await expect.poll(() => tabs().length).toBe(1);
  await other.waitForTimeout(2500);
  await other.close({ runBeforeUnload: false });
  await clean();
  expect(downloads).toHaveLength(3);

  // States that a test file can't reach, with a script that only says them.
  videos.state.delay = 0;
  const say = (note: object) =>
    dashboard.evaluate((note) => {
      chrome.tabs.connect = (() => ({
        onMessage: {
          addListener: (f: (n: object) => void) => setTimeout(() => f(note), 100),
        },
        onDisconnect: { addListener: () => {} },
        postMessage: () => {},
        disconnect: () => {},
      })) as unknown as typeof chrome.tabs.connect;
    }, note);
  for (const [name, note, words] of [
    [
      'over',
      { type: 'done', bytes: 212_000_001, part: 1, of: 1 },
      /עדיין גדול מ-.?200 MB.: 213\sMB/,
    ],
    ['failed', { type: 'failed' }, 'ההקטנה נכשלה'],
    ['unsupported', { type: 'unsupported' }, 'הדפדפן הזה לא יכול'],
    ['working', { type: 'progress', done: 0.34 }, '34%'],
  ] as const) {
    await say(note);
    await run(SMALL);
    await expect(bar).toContainText(words);
    await shot(name, name === 'working');
  }
  videos.close();
});

const SHOTS = process.env.NOTEBOOK_SHOTS;

/** Pictures for the UX review, only when a folder for them is given. */
async function picture(page: Page, name: string) {
  for (const width of [1440, 780, 400]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await fitsWidth(page), `${name} at ${width}`).toBe(true);
    if (!SHOTS) continue;
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: join(SHOTS, `${name}-${width}-${colorScheme}.png`),
        fullPage: true,
      });
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
}

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Chrome saves downloads by its own rules and into `folder`, not the way Playwright takes them. */
async function startWithDownloads(info: TestInfo, folder: string, videoPort = 1) {
  const profile = info.outputPath('profile');
  mkdirSync(join(profile, 'Default'), { recursive: true });
  writeFileSync(
    join(profile, 'Default', 'Preferences'),
    // Chrome's "ask where to save" stays off: headless has no window to answer it (docs/NOTEBOOK.md).
    JSON.stringify({ download: { default_directory: folder, prompt_for_download: false } }),
  );
  const extension = await start(profile, 1, [], 'he', videoPort);
  // The folder was there already, so `start` did not wait for the page that opens on install.
  await expect
    .poll(() => extension.context.pages().some((p) => p.url().endsWith('/options.html')))
    .toBe(true);
  const session = await extension.context.newCDPSession(await extension.context.newPage());
  await session.send('Browser.setDownloadBehavior', { behavior: 'default' });
  return extension;
}

/** Another program's reading of a ZIP: each path and its text, every CRC checked. */
const unzip = (file: string): Record<string, string> =>
  JSON.parse(
    execFileSync(
      'python3',
      [
        '-I',
        '-c',
        'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:z.read(n).decode() for n in z.namelist()}))',
        file,
      ],
      { encoding: 'utf8' },
    ),
  );

test('class files are downloaded: one ZIP, loose files, or a single one', async ({
  moodle,
}, info) => {
  test.setTimeout(150_000);
  const folder = info.outputPath('downloads');
  const { state } = moodle;
  state.files = ['מצגת 1', 'דף עבודה', 'נתוני תרגיל', 'דף הנחיות'];
  state.tracked = 950;
  state.resources = {
    950: { file: 'slides.pdf', type: PDF, body: '%PDF-1.7 שקפים' },
    951: { file: 'sheet.docx', type: DOCX, body: 'PK docx' },
    952: { file: 'data.xlsx', type: XLSX, body: 'PK xlsx' },
    953: { file: 'page.html', type: 'text/html; charset=utf-8', body: '<p>הנחיות</p>' },
  };
  state.folders = {
    960: {
      name: 'תרגולים',
      files: {
        'תרגיל 1.pdf': { type: PDF, body: '%PDF תרגיל' },
        'פתרונות/פתרון 1.xlsx': { type: XLSX, body: 'PK פתרון' },
      },
    },
    961: { name: 'הגשות לדוגמה', files: {} },
    962: {
      name: 'חומרי עזר',
      broken: true,
      files: { 'סיכום.pdf': { type: PDF, body: '%PDF סיכום' } },
    },
  };
  const extension = await startWithDownloads(info, folder);
  await login(extension.context, moodle.url);
  await configure(extension, moodle.url);
  const page = await extension.context.newPage();
  // As before the first download: no permission yet, and the first question is answered "no".
  await page.addInitScript(() => {
    const contains = chrome.permissions.contains.bind(chrome.permissions);
    const request = chrome.permissions.request.bind(chrome.permissions);
    let asked = false;
    chrome.permissions.contains = (async (p: { permissions?: string[] }) =>
      !p.permissions?.includes('downloads') &&
      contains(p as Parameters<typeof contains>[0])) as typeof chrome.permissions.contains;
    chrome.permissions.request = (async (p: Parameters<typeof request>[0]) => {
      if (asked) return request(p);
      asked = true;
      return false;
    }) as typeof chrome.permissions.request;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#files`);
  const card = page.locator('#panel-files [data-course="101"]');
  await card.locator('summary').first().click();
  const button = card.getByRole('button', { name: /^הורדת קבצים:/ });
  const panel = card.locator('.panelbox.nb');
  const heading = panel.locator('h3');
  const summary = panel.locator('[data-at="nb-summary"]');
  const said = page.locator('#panel-files [role="status"]').filter({ hasText: /./ });
  const zipRadio = panel.getByRole('radio', { name: 'קובץ ZIP אחד' });
  const looseRadio = panel.getByRole('radio', { name: 'קבצים נפרדים' });
  const all = panel.getByRole('checkbox', { name: 'בחירת הכול (7)' });
  const box = (name: string) => panel.getByRole('checkbox', { name });
  const retry = panel.getByRole('button', { name: 'ניסיון נוסף' });
  await picture(page, 'closed');

  await button.click();
  await expect(heading).toBeFocused();
  await expect(panel).toContainText('Chrome יבקש אישור לנהל הורדות.');
  const main = panel.locator('.ask-acts .primary');
  await expect(main).toHaveText('הורדה');
  await main.click();
  await expect(panel).toContainText('צריך לבחור לפחות פריט אחד.');
  await expect(panel.getByRole('checkbox').nth(1)).toBeFocused();

  // One file is saved as it is: nothing to choose.
  await box('מצגת 1').check();
  await expect(main).toHaveText('הורדת קובץ אחד');
  await expect(panel.getByRole('radio')).toHaveCount(0);
  await expect(panel).toContainText('ההורדה עלולה לסמן פריט אחד ב-Moodle כ"הושלם".');
  await picture(page, 'choose-one');
  await box('מצגת 1').uncheck();
  await box('תרגולים').check();
  await expect(main).toHaveText('הורדת תיקייה אחת');
  await expect(zipRadio).toBeChecked();

  await all.check();
  await expect(main).toHaveText('הורדת 7 פריטים');
  await expect(panel).toContainText('אי אפשר להוריד מכאן (1)');
  await expect(panel).not.toContainText('200 MB');
  await picture(page, 'choose-zip');
  await looseRadio.check();
  await expect(panel).toContainText('200 MB');
  await expect(panel).toContainText('מעלים רק מה שמותר');
  await picture(page, 'choose-loose');
  await zipRadio.check();
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();

  let release!: () => void;
  state.holdFile = new Promise((resolve) => (release = resolve));
  await main.click();
  await expect(panel.getByRole('alert')).toContainText('ההרשאה לא אושרה');
  await expect(main).toBeFocused();
  await main.click();
  await expect(panel).toContainText('מורידים 1 מתוך 6: מצגת 1');
  await expect(panel.locator('[data-at="nb-progress"]')).toBeFocused();
  await expect(panel).toContainText('עצירה לא תשמור כלום.');
  await picture(page, 'downloading');

  // "עצירה" does not wait for the file.
  await panel.getByRole('button', { name: 'עצירה' }).click();
  await expect(summary).toContainText('ההורדה נעצרה. לא נשמר כלום.');
  await expect(summary).toBeFocused();
  await expect(panel.getByRole('button', { name: 'הצגת הקובץ' })).toHaveCount(0);
  // The folder that can't be read failed for its own reason: it stays listed.
  await expect(panel.locator('li')).toHaveText(['חומרי עזרלא ניתן היה לקרוא את התיקייה.']);
  await expect(panel).not.toContainText('תיקיות ריקות');
  expect(existsSync(join(folder, 'Moodle Helper'))).toBe(false);
  await picture(page, 'result-stopped');
  release();
  state.holdFile = undefined;

  // The login runs out: paused, then going on.
  await retry.click();
  await expect(heading).toBeFocused();
  // The empty folder gave nothing to try again.
  await expect(main).toHaveText('הורדת 6 פריטים');
  await box('הגשות לדוגמה').check();
  state.expired = true;
  await main.click();
  await expect(panel.locator('[data-at="nb-paused"]')).toBeFocused();
  await expect(said).toContainText('צריך להתחבר ל-Moodle');
  await picture(page, 'paused');
  state.expired = false;
  await panel.getByRole('button', { name: 'המשך', exact: true }).click();

  // One folder can't be read: the ZIP holds the rest.
  await expect(summary).toContainText('קובץ ה-ZIP ירד, אבל חסר בו פריט אחד.');
  await expect(summary).toBeFocused();
  await expect(panel).toContainText('תיקיות ריקות: הגשות לדוגמה.');
  await expect(panel).toContainText('לא ניתן היה לקרוא את התיקייה.');
  await expect(panel).toContainText('NotebookLM לא מקבל ZIP.');
  await expect(panel.getByRole('link', { name: 'פתיחת NotebookLM' })).toHaveCount(0);
  await picture(page, 'result-zip-missing');
  const [course] = readdirSync(join(folder, 'Moodle Helper'));
  const inCourse = join(folder, 'Moodle Helper');
  // On the screen only, the ending is kept after its number.
  await expect(panel).toContainText(`שם הקובץ: ${shownName(course!)}`);
  expect(readdirSync(inCourse)).toEqual([course]);
  const made = unzip(join(inCourse, course!));
  expect(made).toEqual({
    'מצגת 1.pdf': state.resources[950]!.body,
    'דף עבודה.docx': 'PK docx',
    'נתוני תרגיל.xlsx': 'PK xlsx',
    'דף הנחיות.html': '<p>הנחיות</p>',
    'תרגולים/תרגיל 1.pdf': '%PDF תרגיל',
    'תרגולים/פתרונות/פתרון 1.xlsx': 'PK פתרון',
  });
  await panel.getByRole('button', { name: 'הצגת הקובץ' }).click();

  // Again: only the folder that failed.
  state.folders[962]!.broken = false;
  await retry.click();
  await expect(box('חומרי עזר')).toBeChecked();
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(1);
  await expect(main).toHaveText('הורדת תיקייה אחת');
  await main.click();
  await expect(summary).toContainText('קובץ ZIP עם קובץ אחד ירד למחשב.');
  await panel.getByRole('button', { name: 'סגירה' }).click();
  await expect(button).toBeFocused();

  await button.click();
  await all.check();
  await main.click();
  await expect(summary).toContainText('קובץ ZIP עם 7 קבצים ירד למחשב.');
  await picture(page, 'result-zip-all');
  await panel.getByRole('button', { name: 'סגירה' }).click();

  // Loose files, flat: every type, with a note on what NotebookLM does not take.
  await button.click();
  await all.check();
  await looseRadio.check();
  await expect(panel).not.toContainText('נפתח חלון שמירה');
  state.holdFile = new Promise((resolve) => (release = resolve));
  await main.click();
  await expect(panel).toContainText('נפתח חלון שמירה לכל קובץ?');
  release();
  state.holdFile = undefined;
  await expect(summary).toContainText('7 קבצים ירדו למחשב.');
  await expect(panel).toContainText('ירדו, אבל NotebookLM לא מקבל אותם (3)');
  await expect(panel.locator('li', { hasText: 'נתוני תרגיל' })).toContainText('קובץ XLSX');
  await expect(panel.locator('li', { hasText: 'דף הנחיות' })).toContainText('קובץ HTML');
  await expect(panel).toContainText('תרגולים – פתרון \u200e1.xlsx');
  await expect(panel).not.toContainText('לא ירדו');
  await panel.getByText('מתאימים ל-NotebookLM (4)').click();
  await expect(panel).toContainText('תרגיל \u200e1.pdf');
  await picture(page, 'result-loose');
  const name = course!.replace(/( \(\d+\))?\.zip$/, '');
  await expect(panel).toContainText(`בתיקייה ${name}. עדיין לא נוספו ל-NotebookLM.`);
  expect(readdirSync(join(inCourse, name)).sort()).toEqual(
    [
      'דף הנחיות.html',
      'דף עבודה.docx',
      'מצגת 1.pdf',
      'נתוני תרגיל.xlsx',
      'חומרי עזר – סיכום.pdf',
      'תרגולים – פתרון 1.xlsx',
      'תרגולים – תרגיל 1.pdf',
    ].sort(),
  );
  await panel.getByRole('button', { name: 'סגירה' }).click();

  // One of each: said in the singular.
  await button.click();
  await box('נתוני תרגיל').check();
  await box('דף עבודה').check();
  await looseRadio.check();
  await main.click();
  await expect(panel).toContainText('ירד, אבל NotebookLM לא מקבל אותו (1)');
  await expect(panel).toContainText('עדיין לא נוסף ל-NotebookLM.');
  await expect(panel).toContainText('מתאימים ל-NotebookLM (1)');
  await panel.getByRole('button', { name: 'סגירה' }).click();

  // None that NotebookLM takes: nothing about it but the note.
  await button.click();
  await box('נתוני תרגיל').check();
  await box('דף הנחיות').check();
  await looseRadio.check();
  await main.click();
  await expect(summary).toContainText('2 קבצים ירדו למחשב.');
  await expect(panel).toContainText('ירדו, אבל NotebookLM לא מקבל אותם (2)');
  await expect(panel).toContainText(`בתיקייה ${name}.`);
  await expect(panel).not.toContainText('עדיין לא');
  await expect(panel).not.toContainText('אם כבר הורדת');
  await expect(panel.locator('details')).toHaveCount(0);
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'הצגת התיקייה' })).toBeVisible();
  await picture(page, 'result-loose-none');
  await panel.getByRole('button', { name: 'סגירה' }).click();
  // Or Chrome would number the next one.
  for (const file of readdirSync(join(inCourse, name))) {
    if (file.startsWith('נתוני תרגיל')) rmSync(join(inCourse, name, file));
  }

  // A single Excel file is saved as it is.
  await button.click();
  await box('נתוני תרגיל').check();
  await main.click();
  await expect(summary).toContainText('הקובץ ירד למחשב.');
  await expect(panel).toContainText('נתוני תרגיל.xlsx');
  await expect(panel.getByRole('button', { name: 'הצגת הקובץ' })).toBeVisible();
  expect(readFileSync(join(inCourse, name, 'נתוני תרגיל.xlsx'), 'utf8')).toBe('PK xlsx');
  await picture(page, 'result-one');
  await panel.getByRole('button', { name: 'סגירה' }).click();
  await button.click();
  await box('מצגת 1').check();
  // Or Chrome would number it: "(1)".
  rmSync(join(inCourse, name, 'מצגת 1.pdf'));
  await main.click();
  await expect(panel).toContainText('מצגת \u200e1.pdf');
  await expect(summary).toContainText('הקובץ ירד למחשב.');
  await picture(page, 'result-name');
  expect(readdirSync(join(inCourse, name)).filter((f) => f.includes('\u200e'))).toEqual([]);

  // The help link sits with the NotebookLM choice.
  await panel.getByRole('button', { name: 'סגירה' }).click();
  await button.click();
  await all.check();
  await looseRadio.check();

  const [help] = await Promise.all([
    extension.context.waitForEvent('page'),
    panel.getByRole('link', { name: 'איך מוסיפים לנוטבוק?' }).click(),
  ]);
  await expect(help).toHaveURL(/dashboard\.html#help\/notebook$/);
  await expect(help.locator('#panel-help article h2')).toHaveText('מהקורס אל NotebookLM');
  await expect(help.locator('#panel-help ol > li')).toHaveCount(4);
  await expect(help.locator('#panel-help')).not.toContainText('למה זה טוב');
  const demo = help.locator('img.demo').last();
  await expect(demo).toHaveAttribute('src', '/help/notebook-4.png');
  await help.getByRole('button', { name: 'הפעלת ההדגמה' }).click();
  await expect(demo).toHaveAttribute('src', '/help/notebook-4.gif');
  await demo.scrollIntoViewIfNeeded();
  await expect.poll(() => demo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(918);
  await help.getByRole('button', { name: 'עצירת ההדגמה' }).click();
  await expect(demo).toHaveAttribute('src', '/help/notebook-4.png');
  await picture(help, 'help-notebook');

  const options = await openPage(extension, 'options');
  const [guidesPage] = await Promise.all([
    extension.context.waitForEvent('page'),
    options.getByRole('link', { name: 'כל המדריכים' }).click(),
  ]);
  await expect(guidesPage).toHaveURL(/dashboard\.html#help$/);
  await expect(guidesPage.locator('.guide')).toHaveCount(12);
});

test('the help tab: blocks, a guide and back, without Moodle', async ({ moodle }) => {
  test.slow();
  const extension = await start(test.info().outputPath('profile'));
  const { context } = extension;
  const address = `chrome-extension://${extension.id}/dashboard.html`;
  const page = await context.newPage();

  // Before the setup there is no dashboard, and it says why.
  await page.goto(`${address}#help`);
  await expect(page.getByRole('button', { name: 'פתיחת ההגדרות' })).toBeVisible();

  // Not logged in: Moodle gives nothing, and the guides are all there.
  await configure(extension, moodle.url);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('להתחבר ל-Moodle');
  await expect(page.locator('.tabs a')).toHaveCount(7);
  const tab = page.locator('.tabs a[href="#help"]');
  await expect(tab).toHaveAccessibleName('עזרה');
  await expect(tab.locator('.count')).toHaveCount(0);
  const blocks = page.locator('#panel-help .guide');
  await expect(blocks).toHaveCount(12);
  await picture(page, 'help-grid');

  const block = page.locator('.guide[href="#help/hand-in"]');
  await block.click();
  const title = page.locator('#panel-help article h2');
  await expect(title).toHaveText('הגשת קובץ');
  await expect(title).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page).toHaveTitle('עזרה · עוזר Moodle');
  await picture(page, 'help-hand-in');
  await page.goBack();
  await expect(block).toBeFocused();
  await page.locator('.guide[href="#help/ask"]').click();
  await page.locator('#panel-help .back a').last().click();
  await expect(page.locator('.guide[href="#help/ask"]')).toBeFocused();

  await page.goto(`${address}#help/yedion`);
  await page.reload();
  await expect(title).toHaveText('חיבור מידע-נט');
  await picture(page, 'help-yedion');
  await page.locator('#panel-help article p a[href="#tests"]').click();
  await expect(page.locator('#panel-tests')).toBeVisible();

  await page.goto(`${address}#help/nothing`);
  await expect(blocks).toHaveCount(12);
  await page.goto(`chrome-extension://${extension.id}/help.html`);
  await expect(page).toHaveURL(`${address}#help/notebook`);

  // Every picture of every guide loads.
  const guides = await page.goto(`${address}#help`).then(async () => {
    await expect(blocks).toHaveCount(12);
    return blocks.evaluateAll((all) => all.map((a) => a.getAttribute('href')!));
  });
  for (const hash of guides) {
    await page.goto(`${address}${hash}`);
    const images = page.locator('#panel-help img.demo');
    await expect(images.first()).toBeAttached();
    await images.evaluateAll((all) => {
      for (const image of all as HTMLImageElement[]) image.loading = 'eager';
    });
    await expect
      .poll(
        () =>
          images.evaluateAll((all) =>
            (all as HTMLImageElement[]).every((i) => i.naturalWidth >= 612),
          ),
        { message: hash },
      )
      .toBe(true);
  }

  // The bar keeps its height, and nothing scrolls sideways.
  await page.goto(`${address}#help`);
  for (const [width, height] of [
    [320, 133],
    [360, 133],
    [400, 71],
    [780, 65],
    [1440, 65],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    expect(await fitsWidth(page), `at ${width}`).toBe(true);
    const bar = await page.locator('.tabs').boundingBox();
    expect(Math.abs(bar!.height - height), `${bar!.height} at ${width}`).toBeLessThanOrEqual(1);
    const cut = await page
      .locator('.tabs a')
      .evaluateAll((all) =>
        all.filter((a) => a.scrollWidth > a.clientWidth).map((a) => a.textContent),
      );
    expect(cut, `cut at ${width}`).toEqual([]);
    if (process.env.NOTEBOOK_SHOTS) {
      await page.screenshot({
        path: join(process.env.NOTEBOOK_SHOTS, `help-bar-${width}.png`),
        clip: { x: 0, y: bar!.y, width, height: bar!.height },
      });
    }
  }
});

test("handing in: the college's declaration goes after the upload and before the save", async ({
  moodle,
}, info) => {
  const { hand } = moodle.state;
  hand.edit = { declaration: true, originality: true };
  const { panel, button, file, send } = await handInPage(moodle, info);
  await button.click();
  await expect(panel.getByRole('heading', { name: 'הצהרה לפני הגשת מטלה' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'שאלות של Moodle' })).toHaveCount(0);
  const ai = panel.getByRole('group', { name: 'האם השתמשת בכלי בינה מלאכותית?' });
  const purposes = panel.getByRole('group', { name: /עבור אילו מטרות/ });
  await expect(ai.locator('input:checked')).toHaveCount(0);
  await expect(purposes).toHaveCount(0);
  await ai.getByLabel('כן').check();
  await expect(panel.getByLabel('שימוש אחר')).toHaveCount(0);
  await purposes.getByLabel('אחר').check();
  await purposes.getByLabel('ניסוח').check();
  await panel.getByLabel('שימוש אחר').fill('תרגום');
  await expect(panel.getByRole('group', { name: /באילו כלים/ })).toBeVisible();
  // "No" hides all four, and "yes" brings them back as they were.
  await ai.getByLabel('לא').check();
  await expect(purposes).toHaveCount(0);
  await expect(panel.getByRole('group', { name: /באילו כלים/ })).toHaveCount(0);
  await expect(panel.getByLabel('שימוש אחר')).toHaveCount(0);
  await ai.getByLabel('כן').check();
  await expect(purposes.getByLabel('ניסוח')).toBeChecked();
  await expect(panel.getByLabel('שימוש אחר')).toHaveValue('תרגום');
  await ai.getByLabel('לא').check();

  await file.setInputFiles(report);
  await expect(panel).toContainText('ההצהרה שלמעלה תישלח ל-Moodle בשמך, לפני הקובץ.');
  await expect(panel).not.toContainText('התשובות שלמעלה');
  await send.click();
  await expect(panel).toContainText('צריך לסמן כדי להגיש.');
  expect(hand.order).toEqual([]);
  await panel.getByRole('checkbox', { name: /היא תיבדק/ }).check();
  await send.click();
  await expect(panel).toContainText('הוגש לפי Moodle');
  expect(hand.order).toEqual(['upload', 'declare', 'save']);
  const [{ form, formdata }] = hand.declarations as [{ form: string; formdata: string }];
  expect(form).toBe('\\local_declaration\\local\\declaration_options_form');
  const multi = '_qf__force_multiselect_submission';
  expect([...new URLSearchParams(formdata)]).toEqual([
    ['originality-checkbox-form', 'true'],
    ['id', String(HAND_CMID)],
    ['sesskey', moodle.state.sesskey],
    ['_qf__local_declaration_local_declaration_options_form', '1'],
    ['ai_assistance', '0'],
    ['ai_purposes', multi],
    ['ai_tools_used', multi],
    ['studentname', 'סטודנט {לדוגמה} "x" \\'],
    ['cmid', String(HAND_CMID)],
  ]);
  const saved = [...new URLSearchParams(hand.saves[0])];
  expect(saved[0]).toEqual(['originality-checkbox-form', 'true']);
  expect(saved.filter(([name]) => /^(ai_|other_|studentname|_qf__local)/.test(name))).toEqual([]);
});

test('handing in: a declaration that is refused or lost sends no save', async ({
  moodle,
}, info) => {
  const { hand } = moodle.state;
  hand.edit = { declaration: true };
  hand.declare = 'refuse';
  const { panel, button, file, send } = await handInPage(moodle, info);
  await button.click();
  await panel.getByLabel('לא').check();
  await file.setInputFiles(report);
  await send.click();
  await expect(panel).toContainText('Moodle לא קיבל את ההצהרה. הקובץ לא הוגש.');
  await expect(panel).toContainText('התשובה של Moodle: חסר שם');
  await expect(panel.getByRole('link', { name: 'פתיחת המטלה ב-Moodle' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'ביטול' })).toBeVisible();
  expect(hand.saves).toEqual([]);
  await panel.getByRole('button', { name: 'חזרה להצהרה' }).click();
  await expect(panel.locator('input[type=radio]').first()).toBeFocused();
  // Back to the panel, with the answers and the file: sending needs a new press.
  await expect(panel.getByLabel('לא')).toBeChecked();
  await expect(send).toBeVisible();
  expect(hand.declarations).toHaveLength(1);

  hand.declare = 'drop';
  await send.click();
  await expect(panel).toContainText('לא ידוע אם ההצהרה נקלטה ב-Moodle. הקובץ לא הוגש.');
  await expect(panel.getByRole('link', { name: 'פתיחת המטלה ב-Moodle' })).toHaveClass(/primary/);
  await expect(panel.getByRole('button', { name: 'ביטול' })).toBeVisible();
  expect(hand.saves).toEqual([]);

  // Taken this time, and then the answer of the save is lost.
  await panel.getByRole('button', { name: 'חזרה להצהרה' }).click();
  await expect(panel.locator('input[type=radio]').first()).toBeFocused();
  hand.declare = 'accept';
  hand.lose = true;
  await send.click();
  const unclear = 'ההצהרה נשלחה, אבל לא ידוע אם הקובץ הוגש.';
  await expect(panel).toContainText(unclear);
  await expect(panel.getByRole('button', { name: /ניסיון נוסף|חזרה להצהרה/ })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'סגירה' })).toBeVisible();
  const reads = hand.reads.length;
  await panel.getByRole('button', { name: 'בדיקה חוזרת' }).click();
  await expect.poll(() => hand.reads.length).toBeGreaterThan(reads);
  await expect(panel).toContainText(unclear);
  expect(hand.saves).toHaveLength(1);
});

test('dark mode: chosen in the settings, for every page, from the first paint', async ({
  moodle,
}, info) => {
  const extension = await start(info.outputPath('profile'));
  const { context, id, worker } = extension;
  await worker.evaluate((data) => chrome.storage.local.set(data), tabsData(moodle.url));
  const url = `chrome-extension://${id}`;
  const newPage = async () => {
    const page = await context.newPage();
    // What the root element says when the page's first module script runs: after it would flash.
    await page.addInitScript(() =>
      new MutationObserver((_, observer) => {
        const module = document.querySelector('script[type=module]');
        if (!module) return;
        observer.disconnect();
        const theme = document.querySelector('head > script[src="/theme.js"]:not([type])');
        Object.assign(window, {
          atStart: [!!theme, document.documentElement.style.colorScheme],
        });
      }).observe(document, { childList: true, subtree: true }),
    );
    await page.emulateMedia({ colorScheme: 'light' });
    return page;
  };
  const dashboard = await newPage();
  await dashboard.goto(`${url}/dashboard.html`);
  const card = dashboard.locator('#panel-tasks .course-card').first();
  await expect(card).toBeVisible();
  const background = (page: Page, selector = 'body') =>
    page
      .locator(selector)
      .first()
      .evaluate((e) => getComputedStyle(e).backgroundColor);
  const cardColor = () => background(dashboard, '#panel-tasks .course-card');
  const light = [await background(dashboard), await cardColor()];
  await dashboard.emulateMedia({ colorScheme: 'dark' });
  const dark = [await background(dashboard), await cardColor()];
  expect(dark).not.toEqual(light);
  await dashboard.emulateMedia({ colorScheme: 'light' });

  const options = await newPage();
  await options.goto(`${url}/options.html`);
  const choice = options.getByLabel('מצב כהה');
  await expect(choice).toHaveValue('');
  await choice.selectOption('dark');
  await expect(options.getByText('נשמר')).toBeVisible();
  await expect.poll(() => background(options)).toBe(dark[0]);
  // The open dashboard hears of it by itself.
  await expect.poll(async () => [await background(dashboard), await cardColor()]).toEqual(dark);
  await dashboard.reload();
  await expect(card).toBeVisible();
  expect([await background(dashboard), await cardColor()]).toEqual(dark);
  for (const name of ['dashboard', 'popup', 'sidepanel', 'options', 'releases']) {
    const page = await newPage();
    await page.goto(`${url}/${name}.html`);
    await expect.poll(() => page.evaluate('window.atStart'), name).toEqual([true, 'dark']);
    expect(await background(page), name).toBe(dark[0]);
    await page.close();
  }

  // A computer in dark mode, and the choice off.
  await dashboard.emulateMedia({ colorScheme: 'dark' });
  await choice.selectOption('light');
  await expect.poll(async () => [await background(dashboard), await cardColor()]).toEqual(light);
  // Changed in another tab: an open settings page shows it.
  const other = await newPage();
  await other.goto(`${url}/options.html`);
  await other.getByLabel('מצב כהה').selectOption('');
  await expect(choice).toHaveValue('');
  expect(await options.evaluate(() => localStorage.getItem('theme'))).toBeNull();
  await expect.poll(async () => [await background(dashboard), await cardColor()]).toEqual(dark);
  await dashboard.emulateMedia({ colorScheme: 'light' });
  await expect.poll(async () => [await background(dashboard), await cardColor()]).toEqual(light);
});

/** A course's card with its "all recordings" panel, and what Chrome saved. */
async function recordingsQueue(info: TestInfo, moodle: Moodle) {
  const videos = await startVideos();
  const folder = info.outputPath('downloads');
  mkdirSync(folder, { recursive: true });
  const extension = await startWithDownloads(info, folder, videos.port);
  const { context, worker } = extension;
  await login(context, moodle.url);
  await configure(extension, moodle.url);
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html#recordings`);
  const card = page.locator('#panel-recordings [data-course="101"]');
  await card.locator('summary').first().click();
  const button = card.getByRole('button', { name: /^הורדת הקלטות:/ });
  const panel = card.locator('.panelbox.rec-all');
  const bar = page.locator('.job-bar');
  const tabs = () => context.pages().filter((p) => p.url().includes('viewvideo'));
  const clean = async () => {
    await expect
      .poll(() => worker.evaluate(() => chrome.declarativeNetRequest.getSessionRules()), {
        timeout: 15_000,
      })
      .toEqual([]);
    await expect.poll(() => tabs().length, { timeout: 15_000 }).toBe(0);
  };
  /** Finished files only, and whether a partial one is left. */
  const files = () => readdirSync(folder).sort();
  const shot = async (name: string, widths = [1440, 780, 400]) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        const into = (await bar.count()) ? bar : panel;
        await into.evaluate((e) => e.scrollIntoView({ block: 'end' }));
        expect(await fitsWidth(page), `${name} at ${width}`).toBe(true);
        await page.screenshot({ path: info.outputPath(`all-${name}-${width}-${colorScheme}.png`) });
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  return { videos, folder, context, page, card, button, panel, bar, tabs, clean, files, shot };
}

test('all the recordings of a course: one after another, one fails, a stop, a lost login', async ({
  moodle,
}, info) => {
  test.setTimeout(150_000);
  const q = await recordingsQueue(info, moodle);
  const { videos, context, page, card, button, panel, bar, clean, files, shot } = q;
  const main = panel.locator('.ask-acts .primary');

  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(panel.locator('h3')).toBeFocused();
  await expect(main).toHaveText('הורדת 4 הקלטות');
  await expect(panel).toContainText('כשיש רק תצוגה אחת, היא תרד.');
  await expect(panel).toContainText(/זה ייקח זמן: (לפחות|בערך)/);
  await shot('panel');
  await panel.getByLabel('בחירת הכול').uncheck();
  await expect(main).toHaveText('הורדה');
  await main.click();
  await expect(panel).toContainText('צריך לבחור לפחות הקלטה אחת.');
  // Escape does not throw away a choice that was changed.
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await panel.locator('.nb-files input').first().check();
  await expect(main).toHaveText('הורדת הקלטה אחת');
  await shot('few');
  await panel.getByRole('button', { name: 'ביטול' }).click();
  await expect(button).toBeFocused();

  // The permission, refused: the panel and the ticks stay, and nothing is asked of Moodle.
  await page.evaluate(() => {
    const { contains, request } = chrome.permissions;
    Object.assign(window, { real: { contains, request } });
    chrome.permissions.contains = (async () => false) as typeof contains;
    chrome.permissions.request = (async () => false) as typeof request;
  });
  await button.click();
  await expect(panel).toContainText('Chrome יבקש אישור לנהל הורדות ולגשת');
  await panel.locator('.nb-files input').nth(3).uncheck();
  await main.click();
  await expect(panel).toContainText('ההרשאה לא אושרה');
  await expect(main).toHaveText('הורדת 3 הקלטות');
  expect(moodle.state.videoViews).toBe(0);
  await page.evaluate(() =>
    Object.assign(chrome.permissions, (window as unknown as { real: object }).real),
  );
  await panel.locator('.nb-files input').nth(3).check();

  // The second one fails, and the rest go on. Slowly, so that the bar is seen.
  moodle.state.videoBroken = ['3'];
  videos.state.slow = true;
  await main.click();
  await expect(panel).toHaveCount(0);
  await expect(bar.locator('> div[tabindex]')).toBeFocused();
  await expect(bar).toContainText(/הקלטה 1 מתוך 4/);
  await expect(bar).toContainText('מורידים את ההקלטה:', { timeout: 15_000 });
  await shot('running-full', [1440, 780, 400, 320]);
  // A row's own panel waits, in full quality too.
  await card
    .locator('.row')
    .first()
    .getByRole('button', { name: /^הורדה/ })
    .click();
  await expect(card.locator('.video-job')).toContainText('אפשר להתחיל רק אחרי');
  await card.locator('.video-job').getByRole('button', { name: 'ביטול' }).click();
  await button.click();
  await expect(bar.locator('> div[tabindex]')).toBeFocused();
  await expect(panel).toHaveCount(0);
  await page.locator('nav a[href="#tasks"]').click();
  await expect(bar).toContainText(/הקלטה 3 מתוך 4/, { timeout: 30_000 });
  // The next one started only after the one before it was whole.
  expect(files().filter((f) => f.endsWith('.mp4'))).toHaveLength(1);
  await page.locator('nav a[href="#recordings"]').click();
  await expect(bar).toContainText('ירדו 3 מתוך 4 הקלטות.', { timeout: 60_000 });
  await bar.locator('summary').click();
  await expect(bar).toContainText('לא נמצא קובץ וידאו.');
  await shot('some-missing');
  await clean();
  expect(files()).toHaveLength(3);
  for (const file of files()) {
    expect(file).toMatch(/ - (\d{4}-\d\d-\d\d - מסך משותף.*|סרטון הדרכה בלי תאריך)\.mp4$/);
    expect(statSync(join(q.folder, file)).size).toBe(VIDEO_SIZE);
  }

  // Once more, for that one only.
  moodle.state.videoBroken = [];
  videos.state.slow = false;
  await bar.getByRole('button', { name: 'ניסיון נוסף להקלטה אחת' }).click();
  await expect(bar).toContainText('ההקלטה ירדה למחשב.', { timeout: 30_000 });
  expect(files()).toHaveLength(4);
  await shot('done');
  await bar.getByRole('button', { name: 'סגירה' }).click();
  await expect(button).toBeFocused();

  // Stopped in the middle of the second: the first stays, and nothing partial.
  const before = files().length;
  await button.click();
  await panel.getByLabel('תצוגה').selectOption({ label: 'תצוגת דובר' });
  await main.click();
  await expect.poll(() => files().length, { timeout: 30_000 }).toBeGreaterThan(before);
  videos.state.slow = true;
  await expect(bar).toContainText(/הקלטה 2 מתוך 4/);
  await expect(bar).toContainText('מורידים את ההקלטה:', { timeout: 15_000 });
  await bar.getByRole('button', { name: 'עצירה' }).click();
  await expect(bar).toContainText('ההורדה נעצרה. ירדה הקלטה אחת מתוך 4.');
  await expect(bar.getByRole('button', { name: /ניסיון/ })).toHaveCount(0);
  await shot('stopped');
  await clean();
  await page.waitForTimeout(4000);
  expect(files()).toHaveLength(before + 1);
  expect(files().filter((f) => !f.endsWith('.mp4'))).toEqual([]);
  await bar.getByRole('button', { name: 'סגירה' }).click();
  videos.state.slow = false;

  // The login is lost: a pause, and the same recording again.
  await context.clearCookies();
  await button.click();
  await main.click();
  await expect(bar).toContainText('4 הקלטות מחכות.', { timeout: 30_000 });
  await expect(bar.getByRole('link', { name: 'פתיחת Moodle' })).toBeVisible();
  await shot('paused');
  await login(context, moodle.url);
  await bar.getByRole('button', { name: 'המשך' }).click();
  await expect(bar).toContainText('4 הקלטות ירדו למחשב.', { timeout: 60_000 });
  await clean();
  await bar.getByRole('button', { name: 'סגירה' }).click();

  // Only what the date filter shows.
  await page.getByLabel('הוקלטו או הועלו:').selectOption({ value: '7' });
  await button.click();
  await expect(panel).toContainText('לפי סינון התאריכים: 3 מתוך 4 הקלטות.');
  await expect(main).toHaveText('הורדת 3 הקלטות');
  videos.close();
});

test('all the recordings of a course, made small and as sound, saved from Moodle’s tab', async ({
  moodle,
}, info) => {
  test.setTimeout(180_000);
  const q = await recordingsQueue(info, moodle);
  const { videos, context, page, button, panel, bar, clean, files, shot } = q;
  const main = panel.locator('.ask-acts .primary');
  const maker = await context.newPage();
  await maker.goto(`${moodle.url}/login`);
  const source = await makeVideo(maker, { seconds: 30 });
  await maker.close();
  await page.bringToFront();
  const two = async (quality: string) => {
    await button.click();
    await panel.getByLabel('איכות').selectOption({ label: quality });
    await panel.locator('.nb-files input').nth(2).uncheck();
    await panel.locator('.nb-files input').nth(3).uncheck();
    await main.click();
  };

  videos.state.file = source;
  await two('רק קול');
  await expect(bar).toContainText('2 הקלטות ירדו למחשב.', { timeout: 60_000 });
  await clean();
  expect(files()).toHaveLength(2);
  expect(files().every((f) => f.endsWith('.m4a'))).toBe(true);
  await bar.getByRole('button', { name: 'סגירה' }).click();

  videos.state.file = padded(source, 201_000_000);
  videos.state.delay = 700;
  await two('מוקטן, עד \u200e200 MB');
  await expect(bar).toContainText('מקטינים את הסרטון:', { timeout: 30_000 });
  await expect(bar).toContainText('ואת לשונית Moodle שנפתחה');
  await shot('running-small');
  videos.state.delay = 0;
  await expect(bar).toContainText('2 הקלטות ירדו למחשב.', { timeout: 90_000 });
  await clean();
  const made = files().filter((f) => f.endsWith('.mp4'));
  expect(made).toHaveLength(2);
  for (const file of made) {
    expect(file).toContain('מוקטן');
    expect(statSync(join(q.folder, file)).size).toBeLessThan(10_000_000);
  }
  videos.close();
});

test('a conversion that goes silent is started again by itself, once', async ({ moodle }, info) => {
  test.setTimeout(90_000);
  const q = await recordingsQueue(info, moodle);
  const { videos, context, page, card, button, panel, bar, tabs, clean, files } = q;
  const maker = await context.newPage();
  await maker.goto(`${moodle.url}/login`);
  videos.state.file = await makeVideo(maker, { seconds: 5 });
  await maker.close();
  await page.bringToFront();
  // The first `silent` runs say 100% and then nothing. Their minute of waiting is made short.
  await page.evaluate(() => {
    const w = window as unknown as { silent: number; runs: number };
    const connect = chrome.tabs.connect.bind(chrome.tabs);
    const later = window.setTimeout.bind(window);
    let quiet = false;
    window.setTimeout = ((f: () => void, ms?: number) =>
      later(f, quiet && ms === 60_000 ? 1000 : ms)) as typeof window.setTimeout;
    chrome.tabs.connect = ((...args: Parameters<typeof connect>) => {
      w.runs++;
      quiet = w.silent-- > 0;
      if (!quiet) return connect(...args);
      return {
        onMessage: {
          addListener: (f: (note: object) => void) =>
            later(() => f({ type: 'progress', done: 1 }), 100),
        },
        onDisconnect: { addListener: () => {} },
        postMessage: () => {},
        disconnect: () => {},
      };
    }) as unknown as typeof connect;
  });
  const silent = (n: number) =>
    page.evaluate((n) => void Object.assign(window, { silent: n, runs: 0 }), n);
  const runs = () => page.evaluate(() => (window as unknown as { runs: number }).runs);

  // In a queue: both recordings come, each once.
  await silent(1);
  await button.click();
  await panel.getByLabel('איכות').selectOption({ label: 'רק קול' });
  await panel.locator('.nb-files input').nth(2).uncheck();
  await panel.locator('.nb-files input').nth(3).uncheck();
  await panel.locator('.ask-acts .primary').click();
  await expect(bar).toContainText('שומרים את הקול: 100%.');
  await expect(bar).toContainText('2 הקלטות ירדו למחשב.', { timeout: 30_000 });
  expect(await runs()).toBe(3);
  await clean();
  expect(files()).toHaveLength(2);
  await bar.getByRole('button', { name: 'סגירה' }).click();

  // Silent again after the restart: it says so, and does not go on for ever.
  const one = async () => {
    await card
      .locator('.row')
      .nth(1)
      .getByRole('button', { name: /^הורדה/ })
      .click();
    await card.getByLabel('איכות').selectOption({ label: 'רק קול' });
    await card.getByRole('button', { name: 'התחלת ההורדה' }).click();
  };
  await silent(9);
  await one();
  await expect(bar).toContainText('שמירת הקול נכשלה', { timeout: 30_000 });
  expect(await runs()).toBe(2);
  await clean();
  await bar.getByRole('button', { name: 'סגירה' }).click();

  // A cancel while it is silent does not start another.
  await silent(9);
  await one();
  await expect(bar).toContainText('שומרים את הקול: 100%.');
  await bar.getByRole('button', { name: 'ביטול' }).click();
  await expect(bar).toContainText('הפעולה בוטלה');
  await clean();
  expect(await runs()).toBe(1);
  expect(tabs()).toHaveLength(0);
  expect(files()).toHaveLength(2);
  videos.close();
});

/**
 * A lesson too long for one file. The split needs `seconds * (sound + 40 kbps)` over the 165 MB that
 * are aimed at, so instead of a switch in the code the video is ten hours long, with a picture every
 * 10 seconds and a sound packet every 7, which also puts the cut inside a picture.
 */
test('a long lesson is saved in parts, and goes on from the missing one', async ({
  moodle,
}, info) => {
  test.setTimeout(240_000);
  const q = await recordingsQueue(info, moodle);
  const { videos, context, page, card, button, panel, bar, clean, files } = q;
  const maker = await context.newPage();
  await maker.goto(`${moodle.url}/login`);
  const source = await makeVideo(maker, {
    seconds: 36_000,
    width: 128,
    height: 72,
    frame: 10,
    sound: 7,
  });
  const original = await readVideo(maker, source);
  videos.state.file = padded(source, 201_000_000);
  await page.bringToFront();

  // The real script, unless a part is given other words to say, or none.
  await page.evaluate(() => {
    const real = chrome.tabs.connect.bind(chrome.tabs);
    const w = window as unknown as { started: number[]; fake: Record<number, object | null> };
    w.started = [];
    w.fake = {};
    chrome.tabs.connect = ((id: number, info: Parameters<typeof chrome.tabs.connect>[1]) => {
      const heard: ((note: object) => void)[] = [];
      const gone: (() => void)[] = [];
      let port: ReturnType<typeof chrome.tabs.connect> | undefined;
      return {
        onMessage: { addListener: (f: (note: object) => void) => heard.push(f) },
        onDisconnect: { addListener: (f: () => void) => gone.push(f) },
        postMessage(start: { part: number }) {
          w.started.push(start.part);
          const note = w.fake[start.part];
          if (note !== undefined) {
            if (note) setTimeout(() => heard.forEach((f) => f(note)), 100);
            return;
          }
          port = real(id, info);
          heard.forEach((f) => port!.onMessage.addListener(f));
          gone.forEach((f) => port!.onDisconnect.addListener(f));
          port.postMessage(start);
        },
        disconnect: () => port?.disconnect(),
      };
    }) as unknown as typeof chrome.tabs.connect;
  });
  const fake = (notes: Record<number, object | null>) =>
    page.evaluate((notes) => Object.assign(window, { fake: notes, started: [] }), notes);
  const started = () =>
    page.evaluate(() => (window as unknown as { started: number[] }).started.join());
  const working = (part: number, done: number) => ({ type: 'progress', done, part, of: 2 });

  const status = bar.locator('.sr[role="status"]');
  const stopButton = bar.getByRole('button', { name: 'ביטול' });
  const resume = bar.getByRole('button', { name: 'המשך מחלק 2' });
  const close = () => bar.getByRole('button', { name: 'סגירה' }).click();
  const run = async () => {
    await card
      .locator('.row')
      .nth(1)
      .getByRole('button', { name: /^הורדה/ })
      .click();
    await card.getByLabel('איכות').selectOption({ label: 'מוקטן, עד \u200e200 MB' });
    await card.getByRole('button', { name: 'התחלת ההורדה' }).click();
  };
  const picture = async (name: string) => {
    if (!SHOTS) return;
    for (const width of [1440, 400, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await bar.evaluate((e) => e.scrollIntoView({ block: 'end' }));
        expect(await fitsWidth(page), `${name} at ${width}`).toBe(true);
        await page.screenshot({ path: join(SHOTS, `${name}-${width}-${colorScheme}.png`) });
      }
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1440, height: 900 });
  };

  // In the first part, as the script says it.
  await fake({ 1: working(1, 0.23) });
  await run();
  await expect(bar).toContainText('ההקלטה ארוכה, ולכן היא נשמרת בשני חלקים. עכשיו חלק 1.');
  await expect(bar).toContainText('ואת לשוניות Moodle שנפתחות.');
  await expect(status).toHaveText('ההקלטה ארוכה, ולכן היא נשמרת בשני חלקים. עכשיו חלק 1.');
  await picture('part-1');
  await stopButton.click();
  // Nothing was saved: as before.
  await expect(bar).toContainText('הפעולה בוטלה. לא נשמר קובץ.');
  await clean();
  await close();

  // Between the parts and in the second, then cancelled.
  await fake({ 2: null });
  await run();
  await expect(bar).toContainText('עכשיו חלק 2.', { timeout: 60_000 });
  await expect(bar).toContainText('מקטינים את הסרטון: 50%.');
  await expect(bar).not.toContainText('קוראים את הסרטון');
  await expect(status).toHaveText('עכשיו חלק 2 מתוך 2.');
  await picture('part-2');
  await stopButton.click();
  await expect(bar).toContainText('הפעולה בוטלה. חלק 1 מתוך 2 כבר אמור להופיע בהורדות של Chrome.');
  await expect(bar).toHaveClass(/amber/);
  await expect(resume).toBeVisible();
  await picture('cancelled');
  await clean();
  await close();
  for (const file of files()) rmSync(join(q.folder, file));

  // The second part fails, and the next try makes only that one.
  await fake({ 2: { type: 'failed' } });
  await run();
  await expect(bar).toContainText('ההקטנה נכשלה. חלק 1 מתוך 2 כבר אמור להופיע בהורדות של Chrome.', {
    timeout: 60_000,
  });
  await expect(bar).not.toContainText('לא נשמר קובץ');
  await picture('failed');
  await clean();
  await fake({});
  await resume.click();
  await expect(bar).toContainText('הסרטון המוקטן מוכן בשני חלקים:', { timeout: 60_000 });
  await expect(bar).toContainText(/: \d+\sMB, \d+\sMB\. הם אמורים להופיע בהורדות של Chrome\./);
  await expect(status).toContainText('מוכן בשני חלקים');
  expect(await started()).toBe('2');
  await picture('done');
  await clean();
  await expect.poll(() => files().length).toBe(2);
  expect(files().map((f) => f.replace(/^.* - /, ''))).toEqual([
    'חלק 1 מתוך 2.mp4',
    'חלק 2 מתוך 2.mp4',
  ]);
  expect(files()[0]).toContain('מוקטן - חלק');
  const parts = [];
  for (const file of files()) {
    parts.push(await readVideo(maker, readFileSync(join(q.folder, file))));
  }
  // Every sound packet, byte for byte, in exactly one part.
  expect([...parts[0]!.audio, ...parts[1]!.audio]).toEqual(original.audio);
  expect(Math.abs(parts[0]!.seconds + parts[1]!.seconds - original.seconds)).toBeLessThan(0.5);
  // The cut is at the sound packet of 17,997 s. The picture that plays then ends 3 s later.
  expect(parts[1]!.soundAt).toEqual([0, 7, 14]);
  expect(parts[1]!.pictureAt).toEqual([0, 3, 13]);
  await close();

  // Over the limit, both parts, which only words can show.
  const big = (part: number) => ({ type: 'done', bytes: 212_000_000, part, of: 2 });
  await fake({ 1: big(1), 2: big(2) });
  await run();
  await expect(bar).toContainText('212 MB, 212 MB. הם אמורים');
  await expect(bar).toContainText(/לפחות חלק אחד גדול מ-.?200\sMB\./);
  await expect(bar).toHaveClass(/amber/);
  await clean();
  await close();
  for (const file of files()) rmSync(join(q.folder, file));

  // A queue: one recording, two files.
  const queue = async () => {
    await button.click();
    await panel.getByLabel('איכות').selectOption({ label: 'מוקטן, עד \u200e200 MB' });
    for (const i of [1, 2, 3]) await panel.locator('.nb-files input').nth(i).uncheck();
    await panel.locator('.ask-acts .primary').click();
  };
  const stop = bar.getByRole('button', { name: 'עצירה' });
  await fake({ 1: working(1, 0.23) });
  await queue();
  await expect(bar).toContainText('מקטינים את הסרטון: 23%. חלק 1 מתוך 2.');
  await expect(bar).toContainText('ואת לשוניות Moodle שנפתחות, ואת המחשב דולק.');
  await expect(bar).not.toContainText('ההקלטה ארוכה');
  await picture('queue-working');
  await stop.click();
  await expect(bar).toContainText('ההורדה נעצרה.');
  await close();

  await fake({ 2: null });
  await queue();
  await expect(bar).toContainText('50%. חלק 2 מתוך 2.', { timeout: 60_000 });
  await stop.click();
  await expect(bar).toContainText('לא ירדה אף הקלטה במלואה.');
  await expect(bar).toContainText('מההקלטה האחרונה ירד רק חלק 1 מתוך 2.');
  await clean();
  // It goes on after the part that is saved.
  await fake({});
  await bar.getByRole('button', { name: 'המשך מחלק 2' }).click();
  await expect(bar).toContainText('ההקלטה ירדה למחשב.', { timeout: 60_000 });
  expect(await started()).toBe('2');
  expect(files()).toHaveLength(2);
  await close();
  await clean();
  for (const file of files()) rmSync(join(q.folder, file));

  await fake({ 2: { type: 'failed' } });
  await queue();
  await expect(bar).toContainText('לא ירדה אף הקלטה במלואה.', { timeout: 60_000 });
  await expect(bar.locator('summary')).toContainText('לא ירדו במלואן (1)');
  await bar.locator('summary').click();
  await expect(bar).toContainText('ירד רק חלק 1 מתוך 2.');
  await expect(bar).not.toContainText('ההורדה נכשלה');
  await picture('queue-partial');
  await clean();
  await fake({});
  await bar.getByRole('button', { name: 'המשך מחלק 2' }).click();
  await expect(bar).toContainText('ההקלטה ירדה למחשב.', { timeout: 60_000 });
  expect(await started()).toBe('2');
  await clean();
  expect(files()).toHaveLength(2);
  await close();
  for (const file of files()) rmSync(join(q.folder, file));

  // And straight through.
  await fake({});
  await queue();
  await expect(bar).toContainText('ההקלטה ירדה למחשב.', { timeout: 90_000 });
  expect(await started()).toBe('1,2');
  await clean();
  expect(files().map((f) => f.replace(/^.* - /, ''))).toEqual([
    'חלק 1 מתוך 2.mp4',
    'חלק 2 מתוך 2.mp4',
  ]);
  videos.close();
});

/** A dashboard on `tabsData`, where the saved data is the whole story. */
async function savedDashboard(moodle: Moodle, info: TestInfo) {
  const extension = await start(info.outputPath('profile'));
  await configure(extension, moodle.url);
  await extension.worker.evaluate((data) => chrome.storage.local.set(data), tabsData(moodle.url));
  const page = await extension.context.newPage();
  await page.addInitScript(() => {
    const real = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (async (message: unknown) => {
      if (message !== 'tracker' && message !== 'refresh') return real(message);
      const saved = await chrome.storage.local.get(['tracker', 'cache']);
      return message === 'tracker'
        ? { ok: true, tracker: saved.tracker }
        : { ok: true, cache: saved.cache };
    }) as typeof chrome.runtime.sendMessage;
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extension.id}/dashboard.html`);
  return { extension, page };
}

test('a whole row or lesson opens its link, and its own controls still do their thing', async ({
  moodle,
}, info) => {
  const { extension, page } = await savedDashboard(moodle, info);
  const { context } = extension;
  /** An empty part, away from the words and the controls: `across` the block, at its top. */
  const opens = async (block: ReturnType<Page['locator']>, across: number, address: string) => {
    const { width } = (await block.boundingBox())!;
    // By the request: where the mock leads afterwards is not the point.
    const asked = context.waitForEvent('request', (request) => request.url().includes(address));
    const opened = context.waitForEvent('page');
    await block.click({ position: { x: width * across, y: 6 } });
    await asked;
    await (await opened).close();
  };
  await expect(page.locator('#panel-tasks .course-card').first()).toBeVisible();
  await openCards(page);
  const row = page.locator('#panel-tasks .row').filter({ hasText: 'מטלה 1' });
  await opens(row, 0.5, '/mod/assign/view.php?id=11');
  const tabs = context.pages().length;
  await row.getByRole('button', { name: /^הגשה/ }).click();
  await expect(row.locator('.hand-in')).toBeVisible();
  // One primary button: the open panel has it.
  await expect(page.locator('#panel-tasks .own-add')).not.toHaveClass(/primary/);
  expect(context.pages()).toHaveLength(tabs);

  await openTab(page, 'files');
  await openCards(page);
  const star = page.locator('#panel-files .sect .star').first();
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  expect(context.pages()).toHaveLength(tabs);

  await openTab(page, 'week');
  const lesson = page
    .locator('#panel-week .sem li')
    .filter({ has: page.locator('a[href*="/mod/zoom/"]') });
  await opens(lesson, 0.05, '/course/view.php?id=1');
  const meeting = context.waitForEvent('request', (r) => r.url().includes('/mod/zoom/'));
  await lesson.locator('a[href*="/mod/zoom/"]').click();
  await meeting;
});

test('cards have no side strip, the course mark is there, and the tabs keep their height', async ({
  moodle,
}, info) => {
  const { page } = await savedDashboard(moodle, info);
  await openCards(page);
  const strips = () =>
    page.locator('main *').evaluateAll((all) =>
      all
        .filter((element) => {
          const { borderTopWidth, borderLeftWidth, borderRightWidth } = getComputedStyle(element);
          return borderLeftWidth !== borderTopWidth || borderRightWidth !== borderTopWidth;
        })
        .map((element) => element.className),
    );
  await expect(page.locator('.now .tile.task .mark')).toHaveCount(1);
  await expect(page.locator('#panel-tasks .course-card h2 .mark').first()).toBeVisible();
  expect(await strips()).toEqual([]);
  await openTab(page, 'week');
  await expect(page.locator('#panel-week .sem .item .mark').first()).toBeVisible();
  expect(await strips()).toEqual([]);
  await page.locator('#panel-week .chip[href="#week/exams"]').click();
  await expect(page.locator('#panel-week .cal .exam .mark').first()).toBeVisible();
  expect(await strips()).toEqual([]);
  // What sticks under the tabs counts on these heights.
  for (const [width, height] of [
    [1280, 65],
    [400, 71],
    [360, 133],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(async () => (await page.locator('.tabs').boundingBox())!.height, `at ${width}`)
      .toBe(height);
  }
});
