/** Shared by the What's next card and the calendar card. */
import type { ComponentChildren } from 'preact';
import { dayWords, israelDate } from '../../lib/israelTime';
import { t } from '../../lib/page';

export const clock = (at: number) =>
  israelDate(at, t('locale'), { hour: '2-digit', minute: '2-digit' });

export const fullDate = (at: number) =>
  israelDate(at, t('locale'), { dateStyle: 'medium', timeStyle: 'short' });

/** "Tomorrow · Thu, 24 Dec", and the time when there is one. */
export function When(props: { at: number; time?: string; running?: boolean }) {
  const { at, time, running } = props;
  const { day, date } = dayWords(at, Date.now(), t('locale'));
  return (
    <>
      <strong>{running ? t('meetingNow') : day}</strong>
      {' · '}
      <bdi>{date}</bdi>
      {time && (
        <>
          {' '}
          <bdi dir="ltr">{time}</bdi>
        </>
      )}
    </>
  );
}

export function Notice({ text, children }: { text?: string; children?: ComponentChildren }) {
  return (
    <div class="notice">
      <p>
        {text && t(text)} {children}
      </p>
    </div>
  );
}
