import { render } from 'preact';
import { applyLocale, t } from '../../lib/page';
import { Help } from './Help';
import '../options/style.css';

applyLocale();
document.title = t('helpPageTitle');
render(<Help />, document.getElementById('app')!);
