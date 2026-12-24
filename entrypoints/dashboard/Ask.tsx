import { useRef, useState } from 'preact/hooks';
import { shortCourseName } from '../../lib/courseName';
import { courseUrl } from '../../lib/moodle/search';
import { t } from '../../lib/page';
import type { Course } from '../../lib/tabs';
import { requestYedion } from '../../lib/useYedion';
import { askText, type AskReply, type Asked } from '../../lib/yedion/ask';
import { YEDION_ORIGIN } from '../../lib/yedion/yedion';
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

/** `show` is undefined while busy. */
interface Panel {
  id: number;
  show?: 'askConnect' | 'askLogin' | 'networkError' | 'askManual' | 'askOpened';
  press: number;
}

/** One panel for the whole page, as there is only one pending message. */
export function useAsk(saved?: { asked?: Asked; known: string[]; access: boolean }) {
  const [panel, setPanel] = useState<Panel>();
  const busy = useRef(false);
  const presses = useRef(0);

  async function ask(course: { id: number; name: string }) {
    if (busy.current) return;
    busy.current = true;
    const press = ++presses.current;
    setPanel({ id: course.id, press });
    let show: Panel['show'] = 'askManual';
    try {
      if (!(await browser.permissions.contains({ origins: [YEDION_ORIGIN] }))) {
        show = 'askConnect';
      } else {
        const reply: AskReply = await browser.runtime.sendMessage({
          ask: { courseId: course.id, courseName: course.name },
        });
        if ('state' in reply) show = reply.state;
        else if (openForm(reply.form)) show = 'askOpened';
      }
    } finally {
      busy.current = false;
      setPanel({ id: course.id, show, press });
    }
  }
  return { panel, ask, asked: saved?.asked, known: saved?.known ?? [], access: saved?.access };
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
  asking.panel?.id === course.id ? asking.panel : undefined;

/** The button under a course's name, and when the form was last opened. */
export function AskButton({ course, asking }: { course: Course; asking: Asking }) {
  const panel = panelOf(asking, course);
  const busy = !!panel && !panel.show;
  const openedAt = asking.asked?.[course.id];
  return (
    <>
      <button
        type="button"
        class="ask-button"
        aria-disabled={busy}
        aria-label={`${t(busy ? 'loading' : 'askButton')}: ${course.name}`}
        // The second click of a double click must not press again.
        onClick={(e) => e.detail > 1 || void asking.ask({ id: course.id, name: formName(course) })}
      >
        {t(busy ? 'loading' : 'askButton')}
      </button>
      {openedAt !== undefined && (
        <p class="muted ask-date">
          {t('askLast')} <bdi>{fullDate(openedAt)}</bdi>
        </p>
      )}
    </>
  );
}

/** What came of the press, announced at the top of the course. */
export function AskPanel({ look, course, asking }: { look: Look; course: Course; asking: Asking }) {
  const panel = panelOf(asking, course);
  const show = panel?.show;
  const notice = show === 'askLogin' || show === 'networkError' || show === 'askManual';
  return (
    <div role="status">
      {show && (
        <div key={panel.press} class={notice ? 'notice ask' : 'panelbox ask'}>
          {show === 'askOpened' && (
            <p>
              <strong>{t('askNotSent')}</strong>
            </p>
          )}
          <p>{t(show)}</p>
          {show === 'askOpened' && (
            <Copy text={askText(shortCourseName(formName(course), asking.known))} />
          )}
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
          {show === 'askManual' && (
            <a href={courseUrl(look.baseUrl, course.id)} target="_blank" rel="noreferrer">
              {t('askCoursePage')}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
