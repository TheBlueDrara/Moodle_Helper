import { CourseMark } from '../../components/CourseMark';
import { colorClass } from '../../lib/courseColor';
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

export function Courses(props: {
  baseUrl: string;
  courses: (NonNullable<Cache['courses']>[number] & { fullName: string })[];
  colors: Record<number, number>;
}) {
  const { baseUrl, courses, colors } = props;
  return (
    <details class="courses">
      <summary>
        {t('myCourses')} ({courses.length})
      </summary>
      <ul>
        {courses.map(({ id, name, fullName }) => (
          <li key={id} class={`item ${colorClass(colors, id)}`}>
            <a
              href={`${baseUrl}/course/view.php?id=${id}`}
              title={fullName}
              target="_blank"
              rel="noreferrer"
            >
              <b>
                <CourseMark colour={colorClass(colors, id)} />
                <bdi>{name}</bdi>
              </b>
            </a>
            {/* No grades link: it fails in courses that hide the gradebook, and Moodle doesn't say which. */}
            <a
              class="course-links"
              href={`${baseUrl}/mod/assign/index.php?id=${id}`}
              aria-label={`${t('courseAssignments')}: ${name}`}
              target="_blank"
              rel="noreferrer"
            >
              {t('courseAssignments')}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
