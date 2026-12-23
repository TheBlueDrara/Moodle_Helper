import { render } from 'preact';
import { applyLocale, t } from '../../lib/page';
import { Options } from './Options';
import './style.css';

applyLocale();
document.title = t('settingsPageTitle');
render(<Options />, document.getElementById('app')!);
