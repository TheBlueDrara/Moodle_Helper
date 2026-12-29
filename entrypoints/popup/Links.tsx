import { t } from '../../lib/page';
import type { Cache } from '../../lib/moodle/refresh';

const QUICK_LINKS = [
  ['linkDashboard', '/my/'],
  ['linkCourses', '/my/courses.php'],
  ['linkCalendar', '/calendar/view.php?view=upcoming'],
  ['linkMessages', '/message/index.php', 'unreadMessages'],
  ['linkNotifications', '/message/output/popup/notifications.php', 'unreadNotifications'],
] as const;

export function DashboardLink() {
  return (
    <a
      class="dashboard-link button primary"
      href={browser.runtime.getURL('/dashboard.html')}
      target="_blank"
    >
      {t('openDashboard')}
    </a>
  );
}

export function QuickLinks({ baseUrl, cache }: { baseUrl: string; cache?: Cache }) {
  return (
    <nav class="quick" aria-label={t('quickLinks')}>
      <a href={`${browser.runtime.getURL('/dashboard.html')}#posts/help`} target="_blank">
        {t('askEntry')}
      </a>
      {QUICK_LINKS.map(([label, path, counter]) => {
        const unread = counter && cache?.[counter];
        return (
          <a key={path} href={baseUrl + path} target="_blank" rel="noreferrer">
            {t(label)}
            {unread ? (
              <>
                {' '}
                <span class="badge" title={t('unread')}>
                  {unread}
                </span>
              </>
            ) : null}
          </a>
        );
      })}
    </nav>
  );
}
