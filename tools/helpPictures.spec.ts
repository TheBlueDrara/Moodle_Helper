/**
 * Makes the help tab's pictures, public/help/<guide>-<step>.png: the real extension with invented
 * courses, and a few drawings. Not a test: see README. Look at every picture it wrote.
 *
 * The notebook guide's pictures are only made with NOTEBOOK=1, and its GIF is not made here.
 */
import { chromium, expect, test as base, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'wxt/browser';
import { HAND_CMID, startMoodle, startVideos } from '../tests/e2e/mockMoodle';
import { newContact, startYedion } from '../tests/e2e/mockYedion';
import { makeVideo, padded } from '../tests/e2e/testVideo';

declare const chrome: typeof Browser;

const ROOT = join(import.meta.dirname, '..');
const EXTENSION = join(ROOT, '.output/chrome-mv3-e2e');
const OUT = join(ROOT, 'public/help');
/** A picture, in CSS pixels; it is taken at twice that. */
const [W, H] = [306, 270];
/** A window in which the content of the dashboard and of the settings is as wide as a picture. */
const WINDOW = 370;
const DAY = 86_400_000;

const test = base.extend<{ app: Awaited<ReturnType<typeof launch>> }>({
  // Playwright requires this empty pattern.
  // eslint-disable-next-line no-empty-pattern
  app: async ({}, use, info) => {
    const app = await launch(info.outputPath('profile'));
    await use(app);
    await app.close();
  },
});

async function launch(profile: string) {
  const moodle = await startMoodle();
  const yedion = await startYedion();
  const videos = await startVideos();
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    ignoreDefaultArgs: ['--disable-popup-blocking'],
    viewport: { width: WINDOW, height: 700 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    env: { ...process.env, LANGUAGE: 'he' } as Record<string, string>,
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      `--host-resolver-rules=MAP mock.colman.ac.il 127.0.0.1, MAP wwwi.colman.ac.il 127.0.0.1:${yedion.port}, MAP colmanstreaming.openapp.co.il 127.0.0.1:${videos.port}`,
      '--no-proxy-server',
      '--ignore-certificate-errors',
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  // The settings page opens by itself on install, and may take over a blank tab.
  await expect.poll(() => context.pages().some((p) => p.url().endsWith('options.html'))).toBe(true);
  // The worker can't refresh over the invented data.
  moodle.state.expired = true;
  const login = await context.newPage();
  await login.goto(`${moodle.url}/login`);
  await login.close();
  const set = (data: Record<string, unknown>) =>
    worker.evaluate((data) => chrome.storage.local.set(data), data);
  await set({ baseUrl: moodle.url });
  /** `saved`: the saved data is the whole story, no refresh changes it. */
  const page = async (path: string, saved = true, init?: () => void) => {
    const page = await context.newPage();
    if (saved) {
      await page.addInitScript(() => {
        const real = chrome.runtime.sendMessage.bind(chrome.runtime);
        chrome.runtime.sendMessage = (async (message: unknown) => {
          if (message !== 'tracker' && message !== 'refresh') return real(message);
          const data = await chrome.storage.local.get(['tracker', 'cache']);
          return message === 'tracker'
            ? { ok: true, tracker: data.tracker }
            : { ok: true, cache: data.cache };
        }) as typeof chrome.runtime.sendMessage;
      });
    }
    if (init) await page.addInitScript(init);
    await page.goto(`chrome-extension://${id}/${path}`);
    return page;
  };
  const close = async () => {
    await context.close();
    moodle.close();
    yedion.close();
    videos.close();
  };
  return { context, worker, moodle, yedion, videos, page, set, close };
}

/** Three invented courses with what the pictures show. */
function invented(baseUrl: string, { lessons = true, exams = true } = {}) {
  const now = Date.now();
  const address = (module: string, id: number) => `${baseUrl}/mod/${module}/view.php?id=${id}`;
  const names = ['מבוא לניהול', 'שיווק דיגיטלי', 'סטטיסטיקה'];
  const courses = names.map((name, i) => ({
    id: i + 1,
    name: `2027 א ${name} כהן דנה`,
    activities: [
      {
        id: (i + 1) * 10 + 1,
        kind: 'assign',
        title: 'תרגיל 1',
        url: address('assign', (i + 1) * 10 + 1),
        due: now + (i + 2) * DAY,
        status: 'טרם הוגש',
      },
    ],
    posts: [{ id: 70 + i, title: 'שעות קבלה בשבוע הבא', at: now - (i + 1) * DAY }],
    changes: { at: now, posts: [], files: [] },
  }));
  const module = (id: number, name: string) => ({
    id,
    name,
    section: 'יחידה 1: מבוא',
    module: 'resource',
    url: address('resource', id),
  });
  return {
    courseColors: { baseUrl, slots: { 1: 1, 2: 2, 3: 3 } },
    tracker: { baseUrl, fetchedAt: now, courses },
    cache: {
      baseUrl,
      fetchedAt: now,
      items: courses.map((course, i) => ({
        id: course.activities[0]!.id,
        kind: 'homework',
        title: 'תרגיל 1',
        course: { id: course.id, name: course.name },
        at: course.activities[0]!.due,
        durationMs: 0,
        actionable: true,
        url: address('assign', (i + 1) * 10 + 1),
      })),
    },
    searchIndex: {
      baseUrl,
      at: now,
      courses: courses.map((course) => ({
        id: course.id,
        name: course.name,
        items: [
          module(course.id * 100, 'מצגת 1 - מבוא'),
          module(course.id * 100 + 1, 'דף נוסחאות'),
        ],
      })),
    },
    tests: {
      readAt: now,
      tests: [
        {
          key: 't0',
          course: '900000 מבוא לניהול',
          name: 'מבחן אמצע',
          lecturer: 'כהן דנה',
          sitting: 'א',
          grade: 'טרם',
          appealBy: '',
          notebook: true,
          solution: true,
        },
      ],
    },
    lessons: {
      readAt: now,
      items: lessons
        ? [
            {
              title: names[0]!,
              room: '101',
              start: now + DAY,
              end: now + DAY + 5_400_000,
            },
          ]
        : [],
    },
    ...(exams && {
      exams: {
        readAt: now,
        items: [
          {
            course: '900000 מבוא לניהול',
            type: 'מבחן סופי',
            sitting: 'א',
            room: '204',
            start: now + 12 * DAY,
            timed: true,
          },
        ],
      },
    }),
  };
}

const frame = (target: Locator) =>
  target.evaluate((element: HTMLElement, width) => {
    element.style.outline = '3px solid #d33';
    // Inside, where there is no room around it.
    element.style.outlineOffset = element.offsetWidth > width - 16 ? '-3px' : '3px';
    if (getComputedStyle(element).borderRadius === '0px') element.style.borderRadius = '6px';
  }, W);

interface Shot {
  /** Framed, and what the picture is taken around. */
  target?: Locator | Locator[];
  /** Instead of a frame: only what the picture is taken around. */
  around?: Locator;
  /** Where the middle of that stands, from the top. */
  at?: number;
  /** As the window shows it, for what is fixed to the window; `under` is scrolled behind it. */
  window?: Locator;
}

/** One crop of the page, never scaled. */
async function shot(page: Page, name: string, shot: Shot) {
  const targets = [shot.target ?? []].flat();
  const main = targets[0] ?? shot.around;
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo(0, 0);
  });
  await shot.window?.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  // Folds open softly, and nothing is pictured half way.
  await page.waitForTimeout(400);
  for (const target of targets) {
    await expect(target).toBeVisible();
    await frame(target);
  }
  const size = page.viewportSize()!;
  let x = (size.width - W) / 2;
  let y = 0;
  if (main) {
    const box = (await main.boundingBox())!;
    const top = shot.window ? 0 : await page.evaluate(() => scrollY);
    // The frame reaches 6 px further. A wide one is framed inside, and stands in the middle.
    x =
      box.width > W - 16
        ? box.x + (box.width - W) / 2
        : Math.min(Math.max(x, box.x + box.width + 8 - W), box.x - 8);
    y = box.y + top + box.height / 2 - H * (shot.at ?? 0.5);
  }
  const full = shot.window ? size.height : await page.evaluate(() => document.body.scrollHeight);
  const png = await page.screenshot({
    fullPage: !shot.window,
    clip: {
      x: Math.max(0, Math.min(x, size.width - W)),
      y: Math.max(0, Math.min(y, Math.max(full, size.height) - H)),
      width: W,
      height: H,
    },
  });
  writeFileSync(join(OUT, `${name}.png`), png);
  for (const target of targets) await target.evaluate((e: HTMLElement) => (e.style.outline = ''));
}

const openCard = async (card: Locator) => {
  await card.locator('details > summary').first().click();
};

test('connecting', async ({ app }) => {
  const { baseUrl } = { baseUrl: app.moodle.url };
  const data = invented(baseUrl, { lessons: false, exams: false });
  await app.set({ ...data, lessons: undefined });
  const unconnected = await app.page('dashboard.html#tests', true, () => {
    const contains = chrome.permissions.contains.bind(chrome.permissions);
    chrome.permissions.contains = (async (p: { origins?: string[] }) =>
      !p.origins?.[0]?.includes('wwwi') && contains(p)) as typeof chrome.permissions.contains;
  });
  const connect = unconnected.getByRole('button', { name: 'חיבור מידע-נט' });
  await shot(unconnected, 'yedion-1', { target: connect, at: 0.4 });
  const week = await app.page('dashboard.html#week');
  await shot(week, 'yedion-2', {
    target: week.locator('#panel-week').getByRole('link', { name: 'פתיחת מידע-נט' }),
    at: 0.45,
  });
  const exams = await app.page('dashboard.html#tests');
  await shot(exams, 'yedion-3', {
    target: exams.locator('#panel-tests .box button.primary'),
    at: 0.4,
  });
});

test('the popup and the side panel', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const popup = await app.page('popup.html');
  // The popup is 360 px wide: narrowed here, or the framed button does not fit in a picture.
  // Not `addStyleTag`: the content security policy refuses it.
  await popup.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('html, body { inline-size: 330px !important }');
    document.adoptedStyleSheets.push(sheet);
  });
  await popup.setViewportSize({ width: 330, height: 600 });
  const side = popup.getByRole('button', { name: 'השארת הרשימה פתוחה בצד' });
  await expect(popup.locator('a.item').first()).toBeVisible();
  // The popup's button is fixed to the bottom of its window.
  await shot(popup, 'popup-2', { target: side, at: 0.85, window: side });
  // As narrow as a side panel may be.
  const panel = await app.page('sidepanel.html');
  await panel.setViewportSize({ width: W, height: H });
  await expect(panel.locator('a.item').first()).toBeVisible();
  await shot(panel, 'popup-3', {});
});

test('reminders', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const dashboard = await app.page('dashboard.html');
  // The header has less around it than the tabs' content.
  await dashboard.setViewportSize({ width: 338, height: 700 });
  await shot(dashboard, 'reminders-1', {
    target: dashboard.locator('header').getByRole('button', { name: 'הגדרות' }),
    at: 0.25,
  });
  const options = await app.page('options.html', false);
  await expect(options.locator('select').first()).toBeEnabled();
  await shot(options, 'reminders-2', { target: options.locator('select').first() });
  await shot(options, 'reminders-3', {
    target: options.locator('label', { hasText: 'התראה על ציון חדש ב-Moodle' }),
  });
});

test('own task', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const page = await app.page('dashboard.html');
  const panel = page.locator('#panel-tasks');
  const add = panel.getByRole('button', { name: 'הוספת משימה' });
  await shot(page, 'own-task-1', { target: add, at: 0.12 });
  await add.click();
  const form = panel.locator('.own-form');
  await form.getByLabel('מה צריך לעשות').fill('לקרוא פרק 3');
  await form.getByLabel('קורס').selectOption({ index: 1 });
  await form.getByLabel('תאריך').fill(new Date(Date.now() + DAY).toISOString().slice(0, 10));
  const save = form.getByRole('button', { name: 'שמירה' });
  await shot(page, 'own-task-2', { target: save, at: 0.85 });
  await save.click();
  const row = panel.locator('.row').filter({ hasText: 'לקרוא פרק 3' });
  // Saving opens its card.
  await expect(row).toBeVisible();
  await shot(page, 'own-task-3', { target: row.locator('input[type=checkbox]') });
});

test('handing in', async ({ app }) => {
  const data = invented(app.moodle.url);
  const url = `${app.moodle.url}/mod/assign/view.php?id=${HAND_CMID}`;
  data.cache.items[0]!.url = url;
  data.cache.items[0]!.id = HAND_CMID;
  data.tracker.courses[0]!.activities[0]!.id = HAND_CMID;
  data.tracker.courses[0]!.activities[0]!.url = url;
  Object.assign(app.moodle.state.hand.view, { title: 'עבודה 2' });
  Object.assign(app.moodle.state.hand.edit, { title: 'עבודה 2' });
  data.cache.items[0]!.title = 'עבודה 2';
  data.tracker.courses[0]!.activities[0]!.title = 'עבודה 2';
  await app.set(data);
  const page = await app.page('dashboard.html');
  const tasks = page.locator('#panel-tasks');
  const row = tasks.locator('.row').filter({ hasText: 'עבודה 2' });
  await openCard(tasks.locator('.course-card').filter({ hasText: 'מבוא לניהול' }));
  const button = row.getByRole('button', { name: 'הגשה: עבודה 2' });
  await shot(page, 'hand-in-1', { target: button });
  await button.click();
  const file = row.locator('.drop input');
  await expect(file).toBeAttached();
  await shot(page, 'hand-in-2', { target: row.locator('.drop .button'), at: 0.62 });
  await file.setInputFiles({
    name: 'work.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7'),
  });
  const send = row.getByRole('button', { name: 'הגשת הקובץ' });
  await shot(page, 'hand-in-3', { target: send, at: 0.75 });
  await send.click();
  const done = row.getByText('הוגש לפי Moodle').first();
  await expect(done).toBeVisible();
  await shot(page, 'hand-in-4', { target: done });
});

test('the score and the needed grade', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const page = await app.page('dashboard.html#tests');
  const panel = page.locator('#panel-tests');
  const card = panel.locator('.course-card').filter({ hasText: 'מבוא לניהול' });
  await openCard(card);
  const row = card.locator('.row').filter({ has: page.locator('button.score-open') });
  await shot(page, 'score-1', { target: row.locator('button.file').first() });
  await shot(page, 'score-2', { target: row.locator('button.file').nth(1) });
  const open = row.locator('button.score-open');
  await shot(page, 'score-3', { target: open });
  await open.click();
  const form = card.locator('.score-form');
  await form.locator('input[inputmode=numeric]').fill('1234');
  await form.locator('input[type=file]').setInputFiles({
    name: 'answers.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('x'),
  });
  await shot(page, 'score-4', { target: form.getByRole('button', { name: 'חישוב' }), at: 0.9 });
  await form.getByRole('button', { name: 'ביטול' }).click();

  const needed = page.locator('.needed');
  await shot(page, 'needed-1', { target: needed.locator('summary'), at: 0.7 });
  await needed.locator('summary').click();
  const fields = needed.locator('fieldset input');
  await fields.nth(0).fill('85');
  await fields.nth(1).fill('30');
  await shot(page, 'needed-2', { target: [fields.nth(0), fields.nth(1)] });
  await needed.locator('.fields input').first().fill('80');
  const calculate = needed.getByRole('button', { name: 'חישוב' });
  await calculate.click();
  await expect(needed.locator('.answer')).toBeVisible();
  await shot(page, 'needed-3', { target: calculate, at: 0.55 });
});

test('the study pack', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const page = await app.page('dashboard.html#files');
  const card = page.locator('#panel-files .course-card').filter({ hasText: 'מבוא לניהול' });
  await openCard(card);
  const star = card.locator('.star').first();
  await shot(page, 'pack-1', { target: star });
  await star.click();
  const add = card.locator('.pack').getByRole('button', { name: /הוספת הערה/ });
  await shot(page, 'pack-2', { target: add });
  await add.click();
  await card.locator('.pack textarea').fill('לקרוא לפני המבחן');
  await shot(page, 'pack-3', {
    target: card.locator('.pack').getByRole('button', { name: 'שמירה' }),
    at: 0.75,
  });
});

test('recordings', async ({ app }) => {
  const { videos, moodle, context } = app;
  moodle.state.expired = false;
  const maker = await context.newPage();
  await maker.goto(`${moodle.url}/login`);
  videos.state.file = padded(await makeVideo(maker, { seconds: 30 }), 201_000_000);
  const page = await app.page('dashboard.html#recordings', false);
  const card = page.locator('#panel-recordings [data-course="101"]');
  await openCard(card);
  const download = card
    .locator('.row')
    .nth(1)
    .getByRole('button', { name: /^הורדה/ });
  await shot(page, 'recording-1', { target: download });
  await download.click();
  const panel = card.locator('.video-job');
  await panel.getByLabel('איכות').selectOption({ label: 'רק קול' });
  const start = panel.getByRole('button', { name: 'התחלת ההורדה' });
  await shot(page, 'recording-2', { target: start, at: 0.7 });
  // Parts come slowly, so that the bar stays on its way.
  videos.state.delay = 5000;
  await start.click();
  const bar = page.locator('.job-bar');
  await expect(bar.locator('progress')).toBeVisible();
  await page.waitForTimeout(1000);
  // The bar has less around it than the tabs' content.
  await page.setViewportSize({ width: 338, height: 700 });
  await shot(page, 'recording-3', { around: bar, at: 0.7, window: download });
});

test('the calendar file', async ({ app }) => {
  await app.set(invented(app.moodle.url));
  const page = await app.page('dashboard.html#week');
  const fold = page.locator('.calendar-fold');
  await shot(page, 'calendar-1', { target: fold.locator('summary'), at: 0.7 });
  await fold.locator('summary').click();
  const download = fold.getByRole('button', { name: /הורדת קובץ ליומן/ });
  await shot(page, 'calendar-2', { target: download, at: 0.8 });
});

test('asking for a session', async ({ app }) => {
  const { yedion, context } = app;
  Object.assign(yedion.form, newContact(), { email: 'name@example.com' });
  await app.set(invented(app.moodle.url));
  const page = await app.page('dashboard.html');
  // The header has less around it than the tabs' content.
  await page.setViewportSize({ width: 338, height: 700 });
  const entry = page.locator('header .ask-entry');
  await shot(page, 'ask-1', { target: entry, at: 0.25 });
  await entry.click();
  await page.setViewportSize({ width: WINDOW, height: 700 });
  const ask = page.locator('.ask-button').first();
  await expect(ask).toBeVisible();
  await shot(page, 'ask-2', { target: ask });
  const opened = context.waitForEvent('page');
  await ask.click();
  await opened;
  await page.bringToFront();
  const panel = page.locator('.ask');
  const send = panel.getByRole('button', { name: 'שליחה' });
  await expect(send).toBeVisible({ timeout: 20_000 });
  await shot(page, 'ask-3', { target: send, at: 0.8 });
  await send.click();
  await expect.poll(() => yedion.sent.length).toBe(1);
  await page.bringToFront();
  const toForm = panel.getByRole('button', { name: 'מעבר לטופס' });
  await expect(toForm).toBeVisible();
  await shot(page, 'ask-4', { target: toForm, at: 0.65 });
});

/** Not our screens: only the words the guides quote, and nothing like a site's logo. */
test('drawings', async ({ app }) => {
  const page = await app.context.newPage();
  await page.setViewportSize({ width: W, height: H });
  const icon = readFileSync(join(ROOT, 'public/icon/48.png')).toString('base64');
  const css = `*{box-sizing:border-box}body{margin:0;width:${W}px;height:${H}px;position:relative;overflow:hidden;font-family:"Noto Sans Hebrew",Arial,sans-serif;background:#eceff1;color:#1b1b1b;direction:rtl;font-size:15px}
.win{position:absolute;inset:14px 14px 44px;background:#fff;border:1px solid #8b9197;border-radius:6px;overflow:hidden}
.bar{height:30px;background:#d9dde0;display:flex;align-items:center;gap:4px;padding:0 8px}.bar b{width:7px;height:7px;border-radius:50%;background:#9aa0a6}
.in{padding:14px}.item{padding:9px 8px;margin-bottom:6px;border-bottom:1px solid #d9dde0}.sub{padding-inline-start:24px;font-weight:600}
.btn{display:inline-block;padding:7px 18px;border:1.5px solid #555;border-radius:6px;font-weight:600}
.mark{outline:3px solid #d33;outline-offset:3px;border-radius:6px}.end{text-align:center;margin-top:20px}
.tools{display:flex;direction:ltr;align-items:center;gap:10px;padding:0 10px;height:52px;background:#d9dde0}
.address{flex:1;height:28px;border-radius:14px;background:#fff}.ico{width:28px;height:28px;display:block}
.tag{position:absolute;bottom:10px;left:14px;font-weight:600;background:#fff;border:1px solid #555;border-radius:4px;padding:0 10px}`;
  const window = (body: string) =>
    `<div class="win"><div class="bar"><b></b><b></b><b></b></div><div class="in">${body}</div></div>`;
  const draw = async (name: string, body: string, scale = 1) => {
    await page.setViewportSize({ width: W * scale, height: H * scale });
    await page.setContent(
      `<style>${css}</style><body style="zoom:${scale}">${body}<div class="tag">איור</div></body>`,
    );
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    writeFileSync(join(OUT, `${name}.png`), await page.screenshot());
  };
  await draw(
    'yedion-4',
    window(
      `<div class="item">בחינות</div><div class="item sub">הצגת מחברות - בחינה</div><div class="end"><span class="btn mark">ביצוע</span></div>`,
    ),
  );
  await draw(
    'popup-1',
    window('').replace(
      '<div class="in"></div>',
      `<div class="tools"><span class="address"></span><img class="ico mark" src="data:image/png;base64,${icon}"></div>`,
    ),
  );
  await draw(
    'calendar-3',
    window(
      `<div class="item">הגדרות</div><div class="item sub"><span class="mark">ייבוא וייצוא</span></div>`,
    ),
  );
  await draw(
    'calendar-4',
    window(
      `<div class="item">ייבוא וייצוא</div><div class="item"><bdi>moodle-calendar-2026-12-25.ics</bdi></div><div class="end"><span class="btn mark">ייבוא</span></div>`,
    ),
  );
});

/** Real screens of the download panel: only with NOTEBOOK=1, as the pictures are kept as they are. */
test('the notebook guide', async ({}, info) => {
  test.skip(!process.env.NOTEBOOK, 'its pictures stay as they are');
  const folder = info.outputPath('downloads');
  const profile = info.outputPath('profile');
  mkdirSync(join(profile, 'Default'), { recursive: true });
  writeFileSync(
    join(profile, 'Default', 'Preferences'),
    JSON.stringify({ download: { default_directory: folder, prompt_for_download: false } }),
  );
  const app = await launch(profile);
  app.moodle.state.expired = false;
  const session = await app.context.newCDPSession(await app.context.newPage());
  await session.send('Browser.setDownloadBehavior', { behavior: 'default' });
  const types = 'application/pdf';
  app.moodle.state.files = ['מצגת 1', 'מצגת 2', 'מצגת 3', 'דף תרגול'];
  app.moodle.state.resources = Object.fromEntries(
    [950, 951, 952, 953].map((id) => [id, { file: `f${id}.pdf`, type: types, body: '%PDF-1.7' }]),
  );
  const page = await app.page('dashboard.html#files', false);
  const card = page.locator('#panel-files [data-course="101"]');
  await openCard(card);
  await card.getByRole('button', { name: /^הורדת קבצים:/ }).click();
  const panel = card.locator('.panelbox.nb');
  await panel.getByRole('checkbox', { name: /^בחירת הכול/ }).check();
  await panel.getByRole('radio', { name: /קבצים נפרדים/ }).check();
  const get = panel.locator('.ask-acts .primary');
  await shot(page, 'notebook-1', { target: get, at: 0.85 });
  await get.click();
  const show = panel.getByRole('button', { name: 'הצגת התיקייה' });
  await expect(show).toBeVisible({ timeout: 30_000 });
  await shot(page, 'notebook-2', { target: show, at: 0.75 });
  await app.close();

  const browser = await chromium.launch({ channel: 'chromium' });
  await notebookDrawings(await browser.newPage({ deviceScaleFactor: 2 }));
  await browser.close();
});

/** Steps 3 and 4, 1.5 times the size of the others. The GIF is step 4's three states. */
async function notebookDrawings(page: Page) {
  const files = [
    'מצגת 1 - מבוא.pdf',
    'מצגת 2 - משתנים.pptx',
    'מצגת 3 - לולאות.pptx',
    'דף תרגול \u200e1.docx',
  ];
  const icon = '<i class="doc"></i>';
  const win = (cls: string, title: string, body: string) =>
    `<div class="win ${cls}"><div class="bar"><b></b><b></b><b></b><span>${title}</span></div><div class="in">${body}</div></div>`;
  const row = (f: string, sel?: boolean) =>
    `<div class="file ${sel ? 'sel' : ''}">${icon}<bdi>${f.replace(/(\d+\.[a-z]+)$/, '\u200e$1')}</bdi></div>`;
  const folder = (sel: boolean) =>
    win('folder', 'קורס לדוגמה 1', files.map((f) => row(f, sel)).join(''));
  const note = (inner: string, over?: boolean) =>
    win('note' + (over ? ' over' : ''), 'NotebookLM', `<h4>מקורות</h4>${inner}`);
  const empty = '<p class="none">עדיין אין כאן קבצים</p>';
  const cursor =
    '<svg class="cur" width="26" height="32" viewBox="0 0 26 32"><path d="M2 2v23l6-5 4 9 5-2-4-9h8z" fill="#111" stroke="#fff" stroke-width="2"/></svg>';
  const tag = '<div class="tag">איור</div>';
  const add =
    win('one', 'NotebookLM', `<h4>מקורות</h4><div class="add">+ הוספת מקורות</div>${empty}`) + tag;
  const dragging =
    folder(true) +
    note('<div class="target">לכאן</div>', true) +
    `<svg class="way" width="459" height="405"><path d="M345 262 Q 240 372 110 262" fill="none" stroke="#d33" stroke-width="4" stroke-dasharray="9 7"/><path d="M110 262 l2 17 M110 262 l16 6" stroke="#d33" stroke-width="4"/></svg><div class="drag">${icon}<span>4 קבצים</span></div>${cursor}` +
    tag;
  const css = `*{box-sizing:border-box}body{margin:0;width:459px;height:405px;position:relative;overflow:hidden;font-family:"Noto Sans Hebrew",Arial,sans-serif;background:#eceff1;color:#1b1b1b;direction:rtl}
  .win{position:absolute;top:20px;width:196px;height:326px;background:#fff;border:1.5px solid #8b9197;border-radius:8px;overflow:hidden}.folder{right:10px;width:236px}.note{left:10px}.one{left:40px;right:40px;width:auto}
  .over{border-color:#333;border-width:2.5px}.bar{height:40px;background:#d9dde0;display:flex;align-items:center;gap:5px;padding:0 9px;font-size:14px;font-weight:600;white-space:nowrap}
  .bar b{flex:none;width:9px;height:9px;border-radius:50%;background:#9aa0a6}.bar span{margin-inline-start:4px}.in{padding:16px 9px}
  .file{display:flex;align-items:center;gap:7px;font-size:16px;padding:9px 5px;border-radius:5px;margin-bottom:6px;white-space:nowrap}.sel{background:#d5dade}
  .note .file{font-size:14px;gap:6px}.file em{font-style:normal;font-weight:700}.doc{display:inline-block;flex:none;width:17px;height:22px;border:1.5px solid #6a7076;border-radius:2px;background:linear-gradient(#fff 7px,#9aa0a6 7px 8px,#fff 8px 12px,#9aa0a6 12px 13px,#fff 13px)}
  h4{margin:0 0 16px;font-size:18px}.none{color:#555;font-size:15px;margin:40px 0;text-align:center}
  .one .in{padding:28px}.one h4{font-size:24px}.add{margin:20px auto;width:max-content;font-size:22px;font-weight:600;padding:12px 24px;border:2px solid #555;border-radius:30px;outline:5px solid #d33;outline-offset:6px}.one .none{margin-top:46px;font-size:18px}
  .target{height:218px;border:2.5px dashed #333;border-radius:8px;background:#f1f3f4;display:flex;justify-content:center;font-size:18px;font-weight:600;padding-top:20px}
  .way{position:absolute;inset:0}.drag{position:absolute;left:150px;top:290px;background:#fff;border:2px solid #d33;border-radius:8px;padding:9px 12px;display:flex;gap:8px;align-items:center;font-size:18px;font-weight:600;box-shadow:0 3px 8px #0004}
  .cur{position:absolute;left:232px;top:324px}.tag{position:absolute;bottom:12px;left:14px;font-size:19px;font-weight:600;background:#fff;border:1.5px solid #555;border-radius:5px;padding:1px 12px}`;
  await page.setViewportSize({ width: 459, height: 405 });
  for (const [name, html] of [
    ['notebook-3', add],
    ['notebook-4', dragging],
  ]) {
    await page.setContent(`<style>${css}</style><body>${html}</body>`);
    writeFileSync(join(OUT, `${name}.png`), await page.screenshot());
  }
}

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));
