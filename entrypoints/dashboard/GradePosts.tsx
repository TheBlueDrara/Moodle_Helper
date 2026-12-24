import { t } from '../../lib/page';
import { isGradeTitle } from '../../lib/moodle/moodleClient';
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
  course: { id: number; name: string; fullName?: string };
}) {
  return (
    <a
      title={course.fullName}
      href={`${baseUrl}/course/view.php?id=${course.id}`}
      target="_blank"
      rel="noreferrer"
      dir="auto"
    >
      {course.name}
    </a>
  );
}

export function Grade({ grade, max }: { grade?: string; max?: string | null }) {
  return max ? (
    <bdi dir="ltr">
      {grade} / {max}
    </bdi>
  ) : (
    <bdi>{grade ?? '—'}</bdi>
  );
}

/** Courses that could not be checked. `all`: none could, so they aren't listed. */
export function NotChecked(props: {
  baseUrl: string;
  courses: { id: number; name: string; fullName?: string }[];
  all: boolean;
  text: string;
  /** Older data is shown under the notice. */
  saved: boolean;
}) {
  const { baseUrl, courses, all, text, saved } = props;
  return (
    <div class="notice">
      <p>{t(text)}</p>
      {!all && (
        <ul>
          {courses.map((course) => (
            <li key={course.id}>
              <CourseLink baseUrl={baseUrl} course={course} />
            </li>
          ))}
        </ul>
      )}
      {saved && <p>{t('savedData')}</p>}
    </div>
  );
}

const gradePostsOf = (course: Tracker['courses'][number]) =>
  (course.posts ?? []).filter((p) => isGradeTitle(p.title));

/** Links to posts whose title mentions a grade. The posts themselves are never read. */
export function GradePosts({ baseUrl, courses, loading }: Props) {
  const format = new Intl.DateTimeFormat(t('locale'), { dateStyle: 'medium' });
  const posts = (courses ?? [])
    .flatMap((course) => gradePostsOf(course).map((post) => ({ ...post, course })))
    .sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity) || 0);
  const unchecked = courses?.filter((c) => c.postsFailed || !c.posts) ?? [];
  // Nothing has been checked yet, and the first answer is still on its way.
  const pending = loading && !courses?.some((c) => c.posts);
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
            <NotChecked
              baseUrl={baseUrl}
              courses={unchecked}
              all={all}
              text={all ? 'gradePostsAllFailed' : 'gradePostsNotChecked'}
              saved={unchecked.some((c) => gradePostsOf(c).length)}
            />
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
                    <bdi title={post.course.fullName}>{post.course.name}</bdi>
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
