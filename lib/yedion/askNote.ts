/**
 * On the college's form page: asks for the pending message and says what happened to it, and presses
 * "ביצוע" when the dashboard's "שליחה" asks for that.
 */
import { t } from '../page';
import type { AskAnswer, AskShown } from './ask';
import { cellText } from './yedion';

// The site's theme isn't ours, so fixed light colours.
const STYLE = `
div { margin-block: 8px; padding: 12px; border-inline-start: 4px solid #7a4b00; border-radius: 8px;
  background: #fff1d6; color: #1b2430; font: 14px/1.45 system-ui, sans-serif; text-align: start; }
p { margin: 0 0 8px; }
p:last-child { margin: 0; }
button { min-height: 32px; padding: 4px 12px; border: 1px solid #7a8594; border-radius: 8px;
  background: #fff; color: #1b2430; font: 600 14px system-ui, sans-serif; cursor: pointer; }
pre { margin: 8px 0 0; font: inherit; white-space: pre-wrap; user-select: all; }
`;

function add(parent: Element, tag: string, text = '') {
  const element = parent.appendChild(document.createElement(tag));
  element.textContent = text;
  return element;
}

function showNote(answer: AskAnswer, box: Element | null) {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  add(root as unknown as Element, 'style', STYLE);
  const note = add(root as unknown as Element, 'div');
  note.setAttribute('role', 'status');
  note.setAttribute('dir', t('dir'));
  // Top of the box's cell: above the editor, which hides the textarea itself.
  (box?.parentElement ?? document.body).prepend(host);

  const filled = answer.result === 'filled';
  add(add(note, 'p'), 'strong', t('askNotSent'));
  const course = add(note, 'p', `${t('askFor')} `);
  add(add(course, 'strong'), 'bdi', answer.courseName);
  course.append(`. ${t('askWrong')}`);
  const text = { filled: 'askFilled', notEmpty: 'askNotEmpty', failed: 'askNotFilled' };
  add(note, 'p', t(text[answer.result]));
  if (!filled) {
    const line = add(note, 'p');
    const button = add(line, 'button', t('askCopy')) as HTMLButtonElement;
    button.type = 'button';
    button.addEventListener('click', () => {
      void navigator.clipboard.writeText(answer.text).then(
        () => (button.textContent = t('askCopied')),
        () => {
          if (line.querySelector('pre')) return;
          const shown = add(line, 'pre', answer.text);
          shown.dir = 'rtl';
          shown.lang = 'he';
        },
      );
    });
  }
  if (answer.earlier) {
    const before = add(note, 'p', t('askBefore'));
    add(
      before,
      'bdi',
      new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium', timeStyle: 'short' }).format(
        answer.earlier,
      ),
    );
    before.append('.');
  }
  return host;
}

const onFormPage = () =>
  [...document.querySelectorAll('h1, h2, h3')].some((h) => cellText(h).includes('פניה למרצה'));

/** The fields the panel shows, and the form's one "ביצוע". Never a hidden input. */
function readForm() {
  const value = (id: string) =>
    document.querySelector<HTMLInputElement>(`input#${id}:not([type=hidden])`)?.value.trim() ?? '';
  const select = document.querySelector<HTMLSelectElement>('select#R1C6');
  const form = document.querySelector<HTMLTextAreaElement>('textarea#R1C4')?.form;
  const [button, ...more] = [
    ...(form?.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      'button, input[type=button], input[type=submit]',
    ) ?? []),
  ].filter((b) => (b instanceof HTMLInputElement ? b.value.trim() : cellText(b)) === 'ביצוע');
  return {
    // One lecturer only: the extension never picks from a list.
    lecturer: select?.options.length === 1 ? (select.options[0]!.textContent ?? '').trim() : '',
    email: value('R1C3'),
    phones: [value('R1C1'), value('R1C2')],
    button: more.length ? undefined : button,
  };
}

/** The form this page load filled for a panel. A reload or another page starts without it. */
let filled: { id: string; button?: HTMLElement; note: Element; pressed: boolean } | undefined;

export const isAsked = (id: string) => filled?.id === id && onFormPage();

/** True only if this is still the form the panel showed; then "ביצוע" is pressed, once. */
export function pressAsk(shown: AskShown): boolean {
  if (!filled || filled.pressed || !isAsked(shown.id)) return false;
  const { lecturer, email, phones, button } = readForm();
  if (!button || button !== filled.button || button.disabled) return false;
  if (!lecturer || lecturer !== shown.lecturer || !email || email !== shown.email) return false;
  if (phones.some((phone, i) => phone !== shown.phones[i])) return false;
  filled.pressed = true;
  filled.note.remove();
  // After the answer: the site's own dialog or a new page would hold it back.
  setTimeout(() => button.click());
  return true;
}

/** Only a page with the form's heading takes the text. */
export async function fillAsked() {
  if (!onFormPage()) return;
  const box = document.querySelector('textarea#R1C4');
  const answer: AskAnswer | null = await browser.runtime.sendMessage({
    takeAsk: { hasBox: !!box },
  });
  if (!answer) return;
  const note = showNote(answer, box);
  const { id, result, text } = answer;
  const { button, ...fields } = readForm();
  const state = { id, button, note, pressed: false };
  filled = state;
  // A press of the user's own counts too, and "not sent yet" stops being true.
  button?.addEventListener('click', () => {
    state.pressed = true;
    note.remove();
  });
  await browser.runtime.sendMessage({ askReady: { id, result, text, ...fields } });
}
