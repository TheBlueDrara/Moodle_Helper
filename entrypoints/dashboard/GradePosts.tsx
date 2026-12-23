import { t } from '../../lib/page';
import type { Tracker } from '../../lib/moodle/tracker';

interface Props {
  baseUrl: string;
  courses?: Tracker['courses'];
  loading: boolean;
}

export function CourseLink({
  baseUrl,
  course,
}: {
  baseUrl: string;
  course: { id: number; name: string };
}) {
  return (
    <a
      href={`${baseUrl}/course/view.php?id=${course.id}`}
      target="_blank"
      rel="noreferrer"
      dir="auto"
    >
      {course.name}
    </a>
  );
}

/** Links to posts whose title mentions a grade. The posts themselves are never read. */
export function GradePosts({ baseUrl, courses, loading }: Props) {
  const format = new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium' });
  const posts = (courses ?? [])
    .flatMap((course) => (course.gradePosts ?? []).map((post) => ({ ...post, course })))
    .sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity) || 0);
  const unchecked = courses?.filter((c) => c.gradePostsFailed || !c.gradePosts) ?? [];
  // Nothing has been checked yet, and the first answer is still on its way.
  const pending = loading && !courses?.some((c) => c.gradePosts);
  const all = !courses || (unchecked.length > 0 && unchecked.length === courses.length);

  return (
    <section class="grade-posts card">
      <h2>{t('gradePosts')}</h2>
      <p class="muted">{t('gradePostsHint')}</p>
      {pending ? (
        <p>{t('loading')}</p>
      ) : (
        <>
          {(all || unchecked.length > 0) && (
            <div class="notice">
              <p>{t(all ? 'gradePostsAllFailed' : 'gradePostsNotChecked')}</p>
              {!all && (
                <ul>
                  {unchecked.map((course) => (
                    <li key={course.id}>
                      <CourseLink baseUrl={baseUrl} course={course} />
                    </li>
                  ))}
                </ul>
              )}
              {unchecked.some((c) => c.gradePosts?.length) && <p>{t('savedData')}</p>}
            </div>
          )}
          {posts.length > 0 ? (
            <ul>
              {posts.map((post) => (
                <li key={post.id}>
                  <a
                    href={`${baseUrl}/mod/forum/discuss.php?d=${post.id}`}
                    target="_blank"
                    rel="noreferrer"
                    dir="auto"
                  >
                    {post.title}
                  </a>
                  <div class="muted">
                    <bdi>{post.course.name}</bdi>
                    {' · '}
                    <bdi>{post.at === undefined ? t('dateUnknown') : format.format(post.at)}</bdi>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            !all && unchecked.length === 0 && <p>{t('noGradePosts')}</p>
          )}
        </>
      )}
    </section>
  );
}
