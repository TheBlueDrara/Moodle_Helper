import { useRef, useState } from 'preact/hooks';
import { knownCourses, shortCourseName } from '../../lib/courseName';
import { t } from '../../lib/page';
import { askText, type AskReply, type Asked } from '../../lib/yedion/ask';
import { YEDION_ORIGIN } from '../../lib/yedion/yedion';
import { CourseLink } from './GradePosts';
import { useYedion } from './Tests';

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

const readAsked = async () => ({
  asked: (await browser.storage.local.get('asked')).asked as Asked | undefined,
  known: await knownCourses(),
});

/** One panel for the whole page, as there is only one pending message. */
export function useAsk() {
  const [panel, setPanel] = useState<Panel>();
  const busy = useRef(false);
  const presses = useRef(0);
  const saved = useYedion(readAsked);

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

/** A course's name with the button that asks its lecturer for office hours. */
export function CourseHead(props: {
  baseUrl: string;
  course: { id: number; name: string };
  asking: ReturnType<typeof useAsk>;
}) {
  const { baseUrl, course, asking } = props;
  const panel = asking.panel?.id === course.id ? asking.panel : undefined;
  const busy = !!panel && !panel.show;
  const show = panel?.show;
  const openedAt = asking.asked?.[course.id];
  const notice = show === 'askLogin' || show === 'networkError' || show === 'askManual';
  return (
    <>
      <div class="course-head">
        <span>
          <CourseLink baseUrl={baseUrl} course={course} />
        </span>
        <button
          type="button"
          aria-disabled={busy}
          aria-label={`${t(busy ? 'loading' : 'askButton')}: ${course.name}`}
          // The second click of a double click must not press again.
          onClick={(e) => e.detail > 1 || void asking.ask(course)}
        >
          {t(busy ? 'loading' : 'askButton')}
        </button>
      </div>
      {openedAt !== undefined && (
        <p class="muted ask-date">
          {t('askLast')}{' '}
          <bdi>
            {new Intl.DateTimeFormat(t('locale'), {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(openedAt)}
          </bdi>
        </p>
      )}
      <div role="status">
        {show && (
          <div key={panel.press} class={notice ? 'notice ask' : 'ask'}>
            {show === 'askOpened' && (
              <p>
                <strong>{t('askNotSent')}</strong>
              </p>
            )}
            <p>{t(show)}</p>
            {show === 'askOpened' && (
              <Copy text={askText(shortCourseName(course.name, asking.known))} />
            )}
            {show === 'askConnect' && !asking.access && (
              <button
                type="button"
                class="primary"
                // Nothing may be awaited before this call, or the click no longer counts.
                onClick={() => void browser.permissions.request({ origins: [YEDION_ORIGIN] })}
              >
                {t('testsConnect')}
              </button>
            )}
            {show === 'askLogin' && (
              <a href={`${baseUrl}/my/`} target="_blank" rel="noreferrer">
                {t('openMoodle')}
              </a>
            )}
            {show === 'askManual' && (
              <a
                href={`${baseUrl}/course/view.php?id=${course.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {t('askCoursePage')}
              </a>
            )}
          </div>
        )}
      </div>
    </>
  );
}
