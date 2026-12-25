import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { courseUrl } from '../../lib/moodle/search';
import { t } from '../../lib/page';
import type { Course } from '../../lib/tabs';
import { requestYedion } from '../../lib/useYedion';
import {
  fillEditor,
  markSent,
  type AskReady,
  type AskReply,
  type Asked,
} from '../../lib/yedion/ask';
import { YEDION_ORIGIN } from '../../lib/yedion/yedion';
import { show as showTab, type Tab } from './getFile';
import { fullDate, type Look } from './parts';

/**
 * The only posting step: opens the college's form in a new tab. False if no tab opened.
 * If the real site refuses posts from the extension, return false here.
 */
function openForm({ action, code }: { action: string; code: string }): boolean {
  // After a slow fetch the click no longer counts, and Chrome would block the tab.
  if (navigator.userActivation && !navigator.userActivation.isActive) return false;
  const name = `ask${Date.now()}`;
  const tab = window.open('', name);
  if (!tab) return false;
  const form = document.createElement('form');
  form.method = 'post';
  form.action = action;
  form.target = name;
  for (const [field, value] of [
    ['WhatToDo', 'SendMailToTeacher'],
    ['CourseCode', code],
  ]) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = field!;
    input.value = value!;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
  // The code can hold an ID number: it must not stay in the page.
  form.remove();
  tab.opener = null;
  return true;
}

type Show =
  | 'askConnect'
  | 'askLogin'
  | 'networkError'
  | 'askManual'
  | 'askManualEmpty'
  | 'preparing'
  | 'ready'
  | 'sending'
  | 'pressed'
  | 'unclear'
  | 'gone'
  | 'login';

/** Waiting for the user's decision: no other request starts meanwhile. */
const OPEN: (Show | undefined)[] = ['preparing', 'ready', 'sending'];
const READY_WAIT = 12_000;

/** `show` is undefined while busy. */
interface Panel {
  course: { id: number; name: string };
  /** "פניה למרצה": the form opens empty, and there is nothing to send from here. */
  contact: boolean;
  uid: string;
  show?: Show;
  /** The form's tab. */
  tabId?: number;
  /** What the form's page reported. In memory only. */
  form?: AskReady;
  /** The message as edited here. */
  text: string;
  empty?: boolean;
  /** Move the focus into the panel, once. */
  focus?: boolean;
}

const toForm = async (tabId: number) => showTab((await browser.tabs.get(tabId)) as Tab);
const askButton = (course: number) => document.querySelector<HTMLElement>(`[data-ask="${course}"]`);

/** One panel for the whole page, as there is only one pending message. */
export function useAsk(saved?: { askSent?: Asked; known: string[]; access: boolean }) {
  const [panel, setState] = useState<Panel>();
  // Read and written at once, unlike the state: the lock on "שליחה" depends on it.
  const now = useRef<Panel | undefined>(undefined);
  const set = useCallback((next?: Panel) => setState((now.current = next)), []);
  const busy = useRef(false);

  useEffect(() => {
    const heard = (message: unknown, sender: { url?: string; tab?: { id?: number } }) => {
      const form = (message as { askReady?: AskReady } | undefined)?.askReady;
      const open = now.current;
      const tabId = sender.tab?.id;
      // Also after the wait: a slow editor, or a login that ends on the form, reports late.
      const waiting = open?.show === 'preparing' || open?.show === 'login';
      if (!form || !waiting || form.id !== open.uid || tabId === undefined) return;
      if (!sender.url?.startsWith(YEDION_ORIGIN.slice(0, -1))) return;
      const focus = document.activeElement === askButton(open.course.id);
      set({ ...open, show: 'ready', tabId, form, text: form.text, focus });
    };
    // After a press, "מעבר לטופס" is offered only while there is a tab to go to. Before it, "שליחה"
    // itself finds out, and says that nothing was sent.
    const closed = (tabId: number) => {
      const open = now.current;
      if (open?.tabId === tabId && open.show !== 'ready' && open.show !== 'sending')
        set({ ...open, tabId: undefined });
    };
    browser.runtime.onMessage.addListener(heard);
    browser.tabs.onRemoved.addListener(closed);
    return () => {
      browser.runtime.onMessage.removeListener(heard);
      browser.tabs.onRemoved.removeListener(closed);
    };
  }, [set]);

  /** Puts the dashboard back in front, and shows the form's tab if it never reports ready. */
  async function waitForForm(uid: string) {
    let formTab: number | undefined;
    setTimeout(async () => {
      const open = now.current;
      if (open?.uid !== uid || open.show !== 'preparing') return;
      try {
        if (formTab !== undefined) await toForm(formTab);
        set({ ...open, show: 'login' });
      } catch {
        set({ ...open, show: 'gone' });
      }
    }, READY_WAIT);
    try {
      const [opened] = await browser.tabs.query({ active: true, currentWindow: true });
      const own = (await browser.tabs.getCurrent())?.id;
      if (own === undefined || opened?.id === own) return;
      formTab = opened?.id;
      await browser.tabs.update(own, { active: true });
    } catch (error) {
      console.warn('Could not come back to the dashboard', error);
    }
  }

  async function ask(course: { id: number; name: string }, contact = false) {
    if (OPEN.includes(now.current?.show)) {
      document.querySelector<HTMLElement>('.ask-title')?.focus();
      return;
    }
    if (busy.current) return;
    busy.current = true;
    const press: Panel = { course, contact, uid: crypto.randomUUID(), text: '' };
    set(press);
    const manual = contact ? 'askManualEmpty' : 'askManual';
    let show: Show | undefined = manual;
    try {
      // Nothing is filled in for "פניה למרצה", so it needs no connection.
      if (!contact && !(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) {
        show = 'askConnect';
      } else {
        const reply: AskReply = await browser.runtime.sendMessage({
          ask: {
            courseId: course.id,
            courseName: course.name,
            id: contact ? undefined : press.uid,
          },
        });
        if ('state' in reply) show = reply.state === 'askManual' ? manual : reply.state;
        else if (openForm(reply.form)) show = contact ? undefined : 'preparing';
      }
    } finally {
      busy.current = false;
      set(show ? { ...press, show } : undefined);
    }
    if (show === 'preparing') await waitForForm(press.uid);
  }

  /** The only way anything is sent: a press on "שליחה". */
  async function send() {
    const open = now.current;
    if (open?.show !== 'ready') return;
    const { tabId, form, text, course } = open;
    if (tabId === undefined || form?.result !== 'filled' || !form.lecturer || !form.email) return;
    if (!text.trim()) return set({ ...open, empty: true });
    // The lock, taken before anything is awaited.
    set({ ...open, show: 'sending', empty: false });
    let show: Show = 'gone';
    try {
      const [written] = await browser.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: fillEditor,
        args: [text, true],
      });
      if (written?.result === 'filled') {
        // From here a silent tab may have pressed.
        show = 'unclear';
        const { id, lecturer, email, phones } = form;
        const answer = await browser.tabs.sendMessage(tabId, {
          askSend: { id, lecturer, email, phones },
        });
        if (answer === true) show = 'pressed';
        else if (answer === false) show = 'gone';
      }
    } catch (error) {
      console.warn('Could not reach the form', error);
    }
    const there = await browser.tabs.get(tabId).then(
      () => true,
      () => false,
    );
    set({ ...open, show, tabId: there ? tabId : undefined, focus: true });
    if (show === 'gone') return;
    await markSent(course.id);
    await toForm(tabId).catch(() => {});
  }

  async function cancel() {
    const open = now.current;
    if (open?.show !== 'ready') return;
    set(undefined);
    askButton(open.course.id)?.focus();
    const { tabId, uid, form } = open;
    // "סגירה" of a form that cannot be sent from here: the user may be typing in its tab.
    if (tabId === undefined || (form && blocked(form))) return;
    // Only the tab that still shows this form is closed.
    const there = await browser.tabs.sendMessage(tabId, { askThere: uid }).catch(() => false);
    if (there === true) await browser.tabs.remove(tabId).catch(() => {});
  }

  const edit = (text: string) => {
    const open = now.current;
    if (open?.show === 'ready') set({ ...open, text, empty: false });
  };

  return {
    panel,
    ask,
    send,
    cancel,
    edit,
    askSent: saved?.askSent,
    known: saved?.known ?? [],
    access: saved?.access,
  };
}

function Copy({ text }: { text: string }) {
  const [state, setState] = useState<'copied' | 'refused'>();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => setState('copied'),
            () => setState('refused'),
          )
        }
      >
        {t(state === 'copied' ? 'askCopied' : 'askCopy')}
      </button>
      {state === 'refused' && (
        <p class="ask-text" dir="rtl" lang="he">
          {text}
        </p>
      )}
    </>
  );
}

export type Asking = ReturnType<typeof useAsk>;

/** The name that the lecturer's form and message get: Moodle's full one. */
const formName = (course: Course) => course.fullName ?? course.name;

const panelOf = (asking: Asking, course: Course) =>
  asking.panel?.course.id === course.id ? asking.panel : undefined;

/** The two buttons under a course's name, and when "שליחה" was last pressed for it. */
export function AskButton({ course, asking }: { course: Course; asking: Asking }) {
  const panel = panelOf(asking, course);
  const sentAt = asking.askSent?.[course.id];
  // Asking makes the card wide: the pressed button keeps its height on the screen.
  const held = useRef<{ button: Element; top: number }>(undefined);
  useLayoutEffect(() => {
    const keep = held.current;
    if (!keep) return;
    held.current = undefined;
    scrollBy(0, keep.button.getBoundingClientRect().top - keep.top);
  });
  const button = (contact: boolean) => {
    const busy = !!panel && !panel.show && panel.contact === contact;
    const label = t(busy ? 'loading' : contact ? 'askContact' : 'askButton');
    return (
      <button
        type="button"
        class={contact ? 'quiet contact-button' : 'ask-button'}
        data-ask={contact ? undefined : course.id}
        aria-disabled={busy}
        aria-label={`${label}: ${course.name}`}
        title={contact ? t('askContactHint') : undefined}
        // The second click of a double click must not press again.
        onClick={(e) => {
          if (e.detail > 1) return;
          const pressed = e.currentTarget;
          if (!OPEN.includes(asking.panel?.show)) {
            held.current = { button: pressed, top: pressed.getBoundingClientRect().top };
          }
          void asking.ask({ id: course.id, name: formName(course) }, contact);
        }}
      >
        {label}
      </button>
    );
  };
  return (
    <>
      <div class="ask-buttons">
        {button(false)}
        {button(true)}
      </div>
      {sentAt !== undefined && panel?.show !== 'pressed' && panel?.show !== 'unclear' && (
        <p class="muted ask-date">
          {t('askBefore')}
          <bdi>{fullDate(sentAt)}</bdi>.
        </p>
      )}
    </>
  );
}

/** Why this form cannot be sent from here. */
function blocked(form: AskReady) {
  if (!form.lecturer) return 'askNoLecturer';
  if (!form.email) return 'askNoEmail';
  if (form.result === 'notEmpty') return 'askNotEmpty';
  if (form.result === 'failed') return 'askNotFilled';
}

const LINES: Partial<Record<Show, string>> = {
  preparing: 'askPreparing',
  sending: 'askSending',
  pressed: 'askPressed',
  unclear: 'askUnclear',
  gone: 'askGone',
  login: 'askLoginTab',
};

/** What came of the press, at the top of the course. Only the short lines are announced. */
export function AskPanel({ look, course, asking }: { look: Look; course: Course; asking: Asking }) {
  const panel = panelOf(asking, course);
  const show = panel?.show;
  // Two, as Preact empties a ref when its element goes, even after another one took it.
  const title = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!panel?.focus) return;
    panel.focus = false;
    (panel.show === 'ready' ? title : result).current?.focus();
  });
  const form = show === 'ready' || show === 'sending' ? panel!.form! : undefined;
  const why = form && blocked(form);
  const titled = show === 'preparing' || !!form;
  const after = show === 'pressed' || show === 'unclear';
  const notice =
    show === 'askLogin' ||
    show === 'networkError' ||
    show === 'askManual' ||
    show === 'askManualEmpty';
  const line = why ?? (panel?.empty ? 'askEmpty' : show && LINES[show]);
  const toFormButton = panel?.tabId !== undefined && (
    <button type="button" onClick={() => void toForm(panel.tabId!).catch(() => {})}>
      {t('askToForm')}
    </button>
  );
  const phones = form?.phones.filter(Boolean).join(', ');
  return (
    <div class={show ? (notice || after ? 'notice ask' : 'panelbox ask') : undefined}>
      {titled && (
        <h3 class="ask-title" tabIndex={-1} ref={title}>
          {t(why ? 'askBlockedTitle' : show === 'sending' ? 'askButton' : 'askSendTitle')}
        </h3>
      )}
      <div role="status">
        {line && (
          <p tabIndex={-1} ref={result}>
            {t(line)}
          </p>
        )}
        {(notice || show === 'askConnect') && <p>{t(show!)}</p>}
      </div>
      {show === 'askConnect' && !asking.access && (
        <button type="button" class="primary" onClick={requestYedion}>
          {t('testsConnect')}
        </button>
      )}
      {show === 'askLogin' && (
        <a href={`${look.baseUrl}/my/`} target="_blank" rel="noreferrer">
          {t('openMoodle')}
        </a>
      )}
      {(show === 'askManual' || show === 'askManualEmpty') && (
        <a href={courseUrl(look.baseUrl, course.id)} target="_blank" rel="noreferrer">
          {t('askCoursePage')}
        </a>
      )}
      {form?.lecturer && (
        <dl class="ask-to">
          <dt>{t('askTo')}</dt>
          <dd>
            <bdi>{form.lecturer}</bdi>
          </dd>
          {form.email && (
            <>
              <dt>{t('askReplyTo')}</dt>
              <dd>
                <bdi>{form.email}</bdi>
              </dd>
            </>
          )}
          {phones && (
            <>
              <dt>{t('askPhone')}</dt>
              <dd>
                <bdi>{phones}</bdi>
              </dd>
            </>
          )}
        </dl>
      )}
      {form && !why && (
        <label>
          {t('askMessage')}
          <textarea
            dir="rtl"
            lang="he"
            rows={7}
            value={panel!.text}
            readOnly={show === 'sending'}
            aria-invalid={panel!.empty}
            onInput={(e) => asking.edit(e.currentTarget.value)}
          />
        </label>
      )}
      {show === 'ready' && (
        <div class="ask-acts">
          {why ? (
            toFormButton
          ) : (
            <button
              type="button"
              class="primary"
              onClick={(e) => e.detail > 1 || void asking.send()}
            >
              {t('askSend')}
            </button>
          )}
          <button type="button" onClick={() => void asking.cancel()}>
            {t(why ? 'askClose' : 'askCancel')}
          </button>
          {(why === 'askNotEmpty' || why === 'askNotFilled') && <Copy text={panel!.text} />}
        </div>
      )}
      {after && toFormButton && <div class="ask-acts">{toFormButton}</div>}
      {show === 'gone' && (
        <div class="ask-acts">
          {toFormButton}
          <Copy text={panel!.text} />
        </div>
      )}
    </div>
  );
}
