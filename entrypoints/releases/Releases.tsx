/** What each version added, by day, and the license. */
import { t } from '../../lib/page';
import { RELEASES } from '../../lib/releases';

const day = (date: string) =>
  new Intl.DateTimeFormat(t('locale'), { dateStyle: 'long' }).format(new Date(`${date}T12:00`));

export function Releases() {
  const mine = browser.runtime.getManifest().version;
  return (
    <main>
      <h1>{t('releasesTitle')}</h1>
      {[...new Set(RELEASES.map((r) => r.date))].map((date) => (
        <section class="card" key={date}>
          <h2>{day(date)}</h2>
          {RELEASES.filter((r) => r.date === date).map(({ version, items }) => (
            <div class="release" key={version}>
              <h3>
                {t('releasesVersion')} <bdi>{version}</bdi>{' '}
                {version === mine && <span class="pill now-on">{t('releasesMine')}</span>}
              </h3>
              <ul>
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      <section class="card">
        <h2>{t('releasesLicense')}</h2>
        <p>{t('releasesLicenseText')}</p>
        <p>
          <a href="/licenses.txt" target="_blank">
            {t('releasesLicenseLink')}
          </a>
        </p>
      </section>
    </main>
  );
}
