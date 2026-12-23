import { Fragment } from 'preact';
import { ErrorNotice, Footer, Page, useMoodleData } from '../../components/Page';
import { t } from '../../lib/page';
import { readTracker, type Tracker, type TrackerResult } from '../../lib/tracker';

const COLUMNS = ['columnName', 'columnType', 'columnDue', 'columnStatus', 'columnGrade'];

function Course({ course }: { course: Tracker['courses'][number] }) {
  const format = new Intl.DateTimeFormat(t('locale'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <section>
      <h2 dir="auto">{course.name}</h2>
      {course.failed ? (
        <p>{t('courseFailed')}</p>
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
              {course.activities.map((a) => (
                <tr key={a.id}>
                  <td>
                    <a href={a.url} target="_blank" rel="noreferrer" dir="auto">
                      {a.title}
                    </a>
                  </td>
                  <td>{t(`type_${a.kind}`)}</td>
                  <td>{a.due === undefined ? '—' : format.format(a.due)}</td>
                  <td dir="auto">{a.status ?? '—'}</td>
                  <td dir="auto">
                    {a.max ? (
                      <bdi dir="ltr">
                        {a.grade} / {a.max}
                      </bdi>
                    ) : (
                      (a.grade ?? '—')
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
  const courses = tracker?.courses.filter((c) => c.failed || c.activities.length);
  const empty = tracker?.courses.filter((c) => !c.failed && !c.activities.length);

  return (
    <>
      {error && <ErrorNotice error={error} baseUrl={baseUrl} />}
      {!tracker && loading && <p>{t('loading')}</p>}
      {tracker?.courses.length === 0 && <p>{t('noActivities')}</p>}
      {courses?.map((course) => (
        <Course key={course.id} course={course} />
      ))}
      {empty && empty.length > 0 && (
        <p>
          {t('emptyCourses')}{' '}
          {empty.map((course, i) => (
            <Fragment key={course.id}>
              {i > 0 && ', '}
              <bdi>{course.name}</bdi>
            </Fragment>
          ))}
        </p>
      )}
      <Footer fetchedAt={tracker?.fetchedAt} loading={loading} onRefresh={refresh} />
    </>
  );
}

export function App() {
  return <Page>{(baseUrl) => <Dashboard key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
