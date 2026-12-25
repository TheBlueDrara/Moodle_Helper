import { render } from 'preact';
import { applyLocale, t } from '../../lib/page';
import { Releases } from './Releases';
import '../options/style.css';

applyLocale();
document.title = t('releasesPageTitle');
render(<Releases />, document.getElementById('app')!);
