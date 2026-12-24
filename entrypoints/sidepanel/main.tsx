import { render } from 'preact';
import { applyLocale } from '../../lib/page';
import { App } from '../popup/App';
import './style.css';

applyLocale();
render(<App panel />, document.getElementById('app')!);
