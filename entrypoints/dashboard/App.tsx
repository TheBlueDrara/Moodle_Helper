import { ErrorNotice, Header, Page, useMoodleData } from '../../components/Page';
import { t } from '../../lib/page';
import {
  courseOrder,
  displayOrder,
  readTracker,
  statusLabel,
  type Activity,
  type Tracker,
  type TrackerResult,
} from '../../lib/moodle/tracker';
import { CourseLink, GradePosts } from './GradePosts';
import { Tests } from './Tests';

const COLUMNS = ['columnName', 'columnDue', 'columnStatus', 'columnGrade'];
const LABELS = {
  graded: ['statusGraded', 'ok'],
  submitted: ['statusSubmitted', 'info'],
  notSubmitted: ['statusNotSubmitted', 'warn'],
  pastDue: ['statusPastDue', 'bad'],
} as const;

function Status({ activity, now }: { activity: Activity; now: number }) {
  const label = statusLabel(activity, now);
  if (!label) return <>—</>;
  const [key, tone] = label === 'other' ? [undefined, 'neutral'] : LABELS[label];
  return (
    <span class={`label ${tone}`} title={activity.status} dir="auto">
      {key ? t(key) : activity.status}
    </span>
  );
}

function Course({ baseUrl, course }: { baseUrl: string; course: Tracker['courses'][number] }) {
  const format = new Intl.DateTimeFormat(t('locale'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const now = Date.now();
  return (
    <section class="card">
      <h2>
        <CourseLink baseUrl={baseUrl} course={course} />
      </h2>
      {course.failed ? (
        <div class="notice">
          <p>{t('courseFailed')}</p>
        </div>
      ) : (
        <div class="scroll">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((key) => (
                  <th key={key} scope="col">
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayOrder(course.activities, now).map((a) => (
                <tr key={a.id}>
                  <td>
                    <a href={a.url} target="_blank" rel="noreferrer" dir="auto">
                      {a.title}
                    </a>
                    <span class="muted">{t(`type_${a.kind}`)}</span>
                  </td>
                  <td class="num" data-label={t('columnDue')}>
                    <bdi>{a.due === undefined ? '—' : format.format(a.due)}</bdi>
                  </td>
                  <td data-label={t('columnStatus')}>
                    <Status activity={a} now={now} />
                  </td>
                  <td class="num" data-label={t('columnGrade')}>
                    {a.max ? (
                      <bdi dir="ltr">
                        {a.grade} / {a.max}
                      </bdi>
                    ) : (
                      <bdi>{a.grade ?? '—'}</bdi>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const loadedTracker = (result: Extract<TrackerResult, { ok: true }>) => result.tracker;

function Dashboard({ baseUrl }: { baseUrl: string }) {
  const {
    data: tracker,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'tracker', loadedTracker, readTracker);
  const courses =
    tracker &&
    courseOrder(tracker.courses, Date.now()).filter((c) => c.failed || c.activities.length);
  const empty = tracker?.courses.filter((c) => !c.failed && !c.activities.length);

  return (
    <>
      <Header fetchedAt={tracker?.fetchedAt} loading={loading} onRefresh={refresh} />
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!tracker} />}
      {!tracker && loading && <p>{t('loading')}</p>}
      <Tests />
      <GradePosts baseUrl={baseUrl} courses={tracker?.courses} loading={loading} />
      {tracker?.courses.length === 0 && <p>{t('noActivities')}</p>}
      {courses?.map((course) => (
        <Course key={course.id} baseUrl={baseUrl} course={course} />
      ))}
      {empty && empty.length > 0 && (
        <section class="card">
          <h2>
            {t('emptyCourses')} ({empty.length})
          </h2>
          <ul>
            {empty.map((course) => (
              <li key={course.id}>
                <CourseLink baseUrl={baseUrl} course={course} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function App() {
  return <Page>{(baseUrl) => <Dashboard key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
