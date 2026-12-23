import { render } from 'preact';
import { applyLocale, t } from '../../lib/page';
import { App } from './App';
import './style.css';

applyLocale();
document.title = t('openDashboard');
render(<App />, document.getElementById('app')!);
