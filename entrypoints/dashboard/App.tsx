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
import { CourseHead, useAsk } from './Ask';
import { Grade, GradePosts } from './GradePosts';
import { Needed } from './Needed';
import { Tests } from './Tests';
import { WhatsNew } from './WhatsNew';
import { WhatsNext } from './WhatsNext';
import { readCache, type RefreshResult } from '../../lib/moodle/refresh';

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

function Course(props: {
  baseUrl: string;
  course: Tracker['courses'][number];
  asking: ReturnType<typeof useAsk>;
}) {
  const { baseUrl, course, asking } = props;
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
      <CourseHead baseUrl={baseUrl} course={course} as="h2" asking={asking} />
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
                    <Grade grade={a.grade} max={a.max} />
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

const loadedCache = (result: Extract<RefreshResult, { ok: true }>) => result.cache;

function Dashboard({ baseUrl }: { baseUrl: string }) {
  const {
    data: tracker,
    error,
    loading,
    refresh,
  } = useMoodleData(baseUrl, 'tracker', loadedTracker, readTracker);
  // The popup's homework list, for the next task. Its failure must not hide the rest, or the reverse.
  const tasks = useMoodleData(baseUrl, 'refresh', loadedCache, readCache);
  const asking = useAsk();
  const refreshAll = () => void Promise.all([refresh(), tasks.refresh()]);
  const courses =
    tracker &&
    courseOrder(tracker.courses, Date.now()).filter((c) => c.failed || c.activities.length);
  const empty = tracker?.courses.filter((c) => !c.failed && !c.activities.length);

  return (
    <>
      <Header
        fetchedAt={tracker?.fetchedAt}
        loading={loading || tasks.loading}
        onRefresh={refreshAll}
      />
      {error && <ErrorNotice error={error} baseUrl={baseUrl} saved={!!tracker} />}
      {!tracker && loading && <p>{t('loading')}</p>}
      <WhatsNext
        baseUrl={baseUrl}
        tracker={tracker}
        trackerLoading={loading}
        items={tasks.data?.items}
        tasksFetchedAt={tasks.data?.fetchedAt}
        tasksLoading={tasks.loading}
        tasksError={tasks.error}
      />
      <WhatsNew baseUrl={baseUrl} tracker={tracker} loading={loading} />
      <Tests />
      <Needed />
      {tracker?.courses.length === 0 && <p>{t('noActivities')}</p>}
      {courses?.map((course) => (
        <Course key={course.id} baseUrl={baseUrl} course={course} asking={asking} />
      ))}
      <GradePosts baseUrl={baseUrl} courses={tracker?.courses} loading={loading} />
      {empty && empty.length > 0 && (
        <section class="card">
          <h2>
            {t('emptyCourses')} ({empty.length})
          </h2>
          <ul>
            {empty.map((course) => (
              <li key={course.id}>
                <CourseHead baseUrl={baseUrl} course={course} as="span" asking={asking} />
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
