import { t } from '../../lib/page';
import type { Cache } from '../../lib/moodle/refresh';

const QUICK_LINKS = [
  ['linkDashboard', '/my/'],
  ['linkCourses', '/my/courses.php'],
  ['linkCalendar', '/calendar/view.php?view=upcoming'],
  ['linkMessages', '/message/index.php', 'unreadMessages'],
  ['linkNotifications', '/message/output/popup/notifications.php', 'unreadNotifications'],
] as const;

export function QuickLinks({ baseUrl, cache }: { baseUrl: string; cache?: Cache }) {
  return (
    <>
      <a
        class="dashboard-link button primary"
        href={browser.runtime.getURL('/dashboard.html')}
        target="_blank"
      >
        {t('openDashboard')}
      </a>
      <nav class="quick" aria-label={t('quickLinks')}>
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
    </>
  );
}

export function Courses(props: { baseUrl: string; courses: NonNullable<Cache['courses']> }) {
  const { baseUrl, courses } = props;
  return (
    <details class="card courses">
      <summary>
        {t('myCourses')} ({courses.length})
      </summary>
      <ul>
        {courses.map(({ id, name }) => (
          <li key={id}>
            <a
              class="title"
              dir="auto"
              href={`${baseUrl}/course/view.php?id=${id}`}
              target="_blank"
              rel="noreferrer"
            >
              {name}
            </a>
            {/* No grades link: it fails in courses that hide the gradebook, and Moodle doesn't say which. */}
            <span class="course-links">
              <a href={`${baseUrl}/mod/assign/index.php?id=${id}`} target="_blank" rel="noreferrer">
                {t('courseAssignments')}
              </a>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
