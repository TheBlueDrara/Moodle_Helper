// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getContactForm } from '../../lib/moodle/moodleClient';
import {
  ASK_TTL,
  askText,
  fillEditor,
  handOut,
  markSent,
  prepareAsk,
  takeAsk,
} from '../../lib/yedion/ask';
import { fillAsked, isAsked, pressAsk } from '../../lib/yedion/askNote';
import { disconnectYedion } from '../../lib/yedion/yedionAccess';
import he from '../../public/_locales/he/messages.json';

const BASE = 'https://moodle.example.ac.il';
const ACTION = 'https://wwwi.colman.ac.il/yedion/login.aspx';
const CODE = 'FAKE000123-7';
const form = (what = 'SendMailToTeacher', code = CODE, action = ACTION) =>
  `<form id="other"><input name="CourseCode" value="x"></form>
<form method=post target=_blank action="${action}"><input type='hidden' name='WhatToDo' value='${what}'>
<input type="hidden" name="CourseCode" value="${code}"><button class="contact-lecturer-btn">x</button></form>`;
const fetchMock = vi.fn<typeof fetch>();
const serve = (html: string) => fetchMock.mockImplementation(async () => new Response(html));
const executeScript = vi.fn();

beforeEach(async () => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  executeScript.mockReset().mockResolvedValue([{ result: 'filled' }]);
  Object.assign(browser.scripting, { executeScript });
  vi.spyOn(browser.i18n, 'getMessage').mockImplementation(
    (key: string) => he[key as keyof typeof he]?.message ?? '',
  );
  await browser.storage.local.set({ baseUrl: BASE });
  document.body.replaceChildren();
});

const everything = async () =>
  JSON.stringify([await browser.storage.local.get(), await browser.storage.session.get()]);

test('reads the college form from the course page', async () => {
  serve(form());
  expect(await getContactForm(BASE, 5)).toEqual({ action: ACTION, code: CODE });
  expect(fetchMock.mock.calls[0]![0]).toBe(`${BASE}/course/view.php?id=5`);
});

test.each([
  ['no form', '<p>nothing</p>'],
  ['another origin', form(undefined, undefined, 'https://evil.example/yedion/login.aspx')],
  ['a look-alike host', form(undefined, undefined, 'https://wwwi.colman.ac.il.evil/yedion/x')],
  ['another action', form('SomethingElse')],
  ['an odd code', form(undefined, '12 &amp; 3')],
  ['an empty code', form(undefined, '')],
])('refuses a form with %s', async (_, html) => {
  serve(html);
  expect(await getContactForm(BASE, 5)).toBeUndefined();
});

test('a press passes the code through and stores it nowhere', async () => {
  serve(form());
  expect(await prepareAsk(5, 'קורס', 'press')).toEqual({ form: { action: ACTION, code: CODE } });
  expect(await everything()).not.toContain(CODE);
});

test('a missing button keeps the text ready; a failed press drops the older one', async () => {
  serve('<p></p>');
  expect(await prepareAsk(5, 'קורס', 'press')).toEqual({ state: 'askManual' });
  expect((await takeAsk())?.text).toBe(askText('קורס'));

  // The message has the short name; the note on the page keeps the full one.
  await browser.storage.local.set({ exams: { items: [{ course: 'מבוא' }] } });
  await prepareAsk(5, '2027 א מבוא כהן דנה', 'press');
  expect(await takeAsk()).toMatchObject({
    courseName: '2027 א מבוא כהן דנה',
    text: askText('מבוא'),
  });

  serve(form());
  await prepareAsk(5, 'קורס', 'press');
  fetchMock.mockRejectedValue(new Error('offline'));
  expect(await prepareAsk(6, 'אחר', 'press')).toEqual({ state: 'networkError' });
  expect(await takeAsk()).toBeNull();
  fetchMock.mockResolvedValue(
    Object.defineProperty(new Response(), 'type', { value: 'opaqueredirect' }),
  );
  expect(await prepareAsk(6, 'אחר', 'press')).toEqual({ state: 'askLogin' });
});

test('the text is handed out once, newest wins, and it expires', async () => {
  serve(form());
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  await prepareAsk(5, 'ישן', 'press');
  await prepareAsk(6, 'חדש', 'press');
  const [first, second] = await Promise.all([takeAsk(), takeAsk()]);
  expect(first?.courseName).toBe('חדש');
  expect(first?.earlier).toBeUndefined();
  expect(second).toBeNull();

  // Opening the form saves no date; only a "שליחה" does.
  expect(await browser.storage.local.get(['asked', 'askSent'])).toEqual({});
  now.mockReturnValue(5000);
  await markSent(6);
  await prepareAsk(6, 'חדש', 'press');
  expect((await takeAsk())?.earlier).toBe(5000);

  await prepareAsk(6, 'חדש', 'press');
  now.mockReturnValue(5001 + ASK_TTL);
  expect(await takeAsk()).toBeNull();
});

test('"פניה למרצה" gets no text, and removes an older one', async () => {
  serve(form());
  await prepareAsk(5, 'קורס', 'press');
  expect(await prepareAsk(5, 'קורס')).toEqual({ form: { action: ACTION, code: CODE } });
  expect(await takeAsk()).toBeNull();
});

test('only a content script on a מידע-נט page gets the text, filled in its own frame', async () => {
  serve(form());
  await prepareAsk(5, 'קורס', 'press');
  const url = 'https://wwwi.colman.ac.il/yedion/fireflyweb.aspx';
  expect(await handOut({ url }, true)).toBeNull();
  expect(await handOut({ url: 'chrome-extension://x/dashboard.html', tab: { id: 1 } }, true)).toBe(
    null,
  );
  const answer = await handOut({ url, tab: { id: 3 }, frameId: 2 }, true);
  expect(answer).toMatchObject({ result: 'filled', courseName: 'קורס' });
  expect(executeScript.mock.calls[0]![0]).toMatchObject({
    target: { tabId: 3, frameIds: [2] },
    world: 'MAIN',
    args: [askText('קורס')],
  });

  await prepareAsk(5, 'קורס', 'press');
  executeScript.mockClear();
  expect(await handOut({ url, tab: { id: 3 } }, false)).toMatchObject({ result: 'failed' });
  expect(executeScript).not.toHaveBeenCalled();
});

test('disconnecting removes the dates and the pending text', async () => {
  Object.assign(browser.scripting, { unregisterContentScripts: vi.fn().mockResolvedValue(0) });
  Object.assign(browser.permissions, { remove: vi.fn() });
  serve(form());
  await browser.storage.local.set({ asked: { 5: 1 }, askSent: { 5: 2 } });
  await prepareAsk(5, 'קורס', 'press');
  await disconnectYedion();
  expect(await browser.storage.local.get(['asked', 'askSent'])).toEqual({});
  expect(await takeAsk()).toBeNull();
});

function editor(html = '', value = '') {
  document.body.innerHTML = `<textarea id="R1C4">${value}</textarea>`;
  const fake = {
    initialized: true,
    html,
    getContent: (options?: object) => (options ? fake.html.replace(/<[^>]*>/g, '') : fake.html),
    setContent: (next: string) => void (fake.html = next),
    save: vi.fn(),
  };
  vi.stubGlobal('tinymce', { get: (id: string) => (id === 'R1C4' ? fake : null) });
  return fake;
}

test('fills only an empty box, as escaped text, a paragraph for each line', async () => {
  const fake = editor('<p><br></p>');
  expect(await fillEditor('א\n<img src=x> "ב"')).toBe('filled');
  expect(fake.html).toBe('<p>א</p><p>&#60;img src=x&#62; &#34;ב&#34;</p>');
  expect(fake.save).toHaveBeenCalled();

  for (const [html, value] of [
    ['<p>שלום</p>', ''],
    ['<p><img src="a"></p>', ''],
    ['', 'טיוטה'],
  ]) {
    const taken = editor(html, value);
    expect(await fillEditor('א')).toBe('notEmpty');
    expect(taken.html).toBe(html);
  }
});

test('the edited text replaces only exactly what was put there', async () => {
  const fake = editor();
  fake.save.mockImplementation(() => (document.querySelector('textarea')!.value = fake.html));
  expect(await fillEditor('א\nב')).toBe('filled');
  expect(await fillEditor('ג\nד', true)).toBe('filled');
  expect(document.querySelector('textarea')!.value).toBe('<p>ג</p><p>ד</p>');
  expect(await fillEditor('ג\n\nד', true)).toBe('filled');
  expect(fake.html).toBe('<p>ג</p><p>&nbsp;</p><p>ד</p>');

  expect(await fillEditor('א & ב < ג', true)).toBe('filled');

  fake.html += '<p>של הסטודנט</p>';
  expect(await fillEditor('ה', true)).toBe('failed');
  expect(fake.html).toContain('של הסטודנט');

  // An editor that does not keep what it is given.
  fake.html = '<p>ג</p><p>&nbsp;</p><p>ד</p>';
  fake.setContent = () => {};
  expect(await fillEditor('ה', true)).toBe('failed');
});

test('gives up when the editor never shows', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('tinymce', undefined);
  const result = fillEditor('א');
  await vi.advanceTimersByTimeAsync(11_000);
  expect(await result).toBe('failed');
  vi.useRealTimers();
});

const formPage = () => {
  document.body.innerHTML = `<h2>פניה למרצה</h2><form>
<select id="R1C6"><option>מרצה לדוגמה</option></select>
<input id="R1C1" value=""><input id="R1C2" value="050-0000000">
<input id="R1C3" value="a@example.com"><div><textarea id="R1C4"></textarea></div>
<button type="button">ביצוע</button></form>`;
  const clicked = vi.fn();
  document.querySelector('button')!.addEventListener('click', clicked);
  return clicked;
};
const SHOWN = {
  id: 'press',
  lecturer: 'מרצה לדוגמה',
  email: 'a@example.com',
  phones: ['', '050-0000000'],
};

/** The page as it is after filling: the report to the dashboard is the second message. */
async function filledPage() {
  const clicked = formPage();
  const sendMessage = vi.fn().mockResolvedValue({
    id: 'press',
    result: 'filled',
    courseName: 'קורס',
    text: 'טקסט',
  });
  Object.assign(browser.runtime, { sendMessage });
  await fillAsked();
  return { clicked, sendMessage };
}

test('the report to the dashboard holds the shown fields, and no hidden input', async () => {
  const { sendMessage } = await filledPage();
  expect(sendMessage.mock.calls[1]![0]).toEqual({
    askReady: { ...SHOWN, result: 'filled', text: 'טקסט' },
  });
  expect(await everything()).not.toContain('example.com');
});

test('"ביצוע" is pressed once, and only after the answer', async () => {
  const { clicked } = await filledPage();
  vi.useFakeTimers();
  expect(isAsked('press')).toBe(true);
  expect(pressAsk(SHOWN)).toBe(true);
  expect(clicked).not.toHaveBeenCalled();
  expect(pressAsk(SHOWN)).toBe(false);
  vi.runAllTimers();
  expect(pressAsk(SHOWN)).toBe(false);
  expect(clicked).toHaveBeenCalledOnce();
  vi.useRealTimers();
});

const $ = <T = HTMLInputElement>(selector: string) => document.querySelector(selector) as T;

test('the user\'s own "ביצוע" takes the "not sent yet" note away', async () => {
  await filledPage();
  const note = () => document.querySelector('textarea')!.previousElementSibling;
  expect(note()).not.toBeNull();
  document.querySelector('button')!.click();
  expect(note()).toBeNull();
});

test.each([
  ['another press', () => {}, { id: 'other' }],
  ['another lecturer', () => ($('option').textContent = 'אחר'), {}],
  ['a second lecturer', () => $('select').append(document.createElement('option')), {}],
  ['another email', () => ($('#R1C3').value = 'b@example.com'), {}],
  ['another phone', () => ($('#R1C1').value = '03'), {}],
  ['a hidden email', () => ($('#R1C3').type = 'hidden'), {}],
  ['no heading', () => $('h2').remove(), {}],
  ['two buttons', () => $('form').append($('button').cloneNode(true)), {}],
  ['a replaced button', () => $('button').replaceWith($('button').cloneNode(true)), {}],
  ['a disabled button', () => ($<HTMLButtonElement>('button').disabled = true), {}],
  ['a press of the user', () => $('button').click(), {}],
])('nothing is pressed after %s', async (_, change, shown) => {
  const { clicked } = await filledPage();
  change();
  clicked.mockClear();
  vi.useFakeTimers();
  expect(pressAsk({ ...SHOWN, ...shown })).toBe(false);
  vi.runAllTimers();
  expect(clicked).not.toHaveBeenCalled();
  vi.useRealTimers();
});

test('the note: only on the form page, above the box, with the earlier date', async () => {
  const sendMessage = vi.fn().mockResolvedValue({
    result: 'notEmpty',
    courseName: '<b>קורס</b>',
    text: 'טקסט',
    earlier: Date.parse('2027-01-10T08:00:00Z'),
  });
  Object.assign(browser.runtime, { sendMessage });
  document.body.innerHTML = '<h2>דף אחר</h2><textarea id="R1C4"></textarea>';
  await fillAsked();
  expect(sendMessage).not.toHaveBeenCalled();

  document.body.innerHTML = '<h2>פניה למרצה</h2><div><textarea id="R1C4"></textarea></div>';
  const writeText = vi.fn().mockRejectedValue(new Error('no'));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await fillAsked();
  expect(sendMessage).toHaveBeenCalledWith({ takeAsk: { hasBox: true } });
  const host = document.querySelector('textarea')!.previousElementSibling!;
  const root = host.shadowRoot!;
  expect(root.querySelector('p')!.textContent).toBe(he.askNotSent.message);
  expect(root.textContent).toContain(he.askNotEmpty.message);
  expect(root.textContent).toContain(he.askWrong.message);
  expect(root.textContent).toContain(`${he.askFor.message} <b>קורס</b>`);
  expect(root.textContent).toContain(he.askBefore.message);
  expect(root.querySelector('b')).toBeNull();
  root.querySelector('button')!.click();
  await vi.waitFor(() => expect(root.querySelector('pre')!.textContent).toBe('טקסט'));
});
