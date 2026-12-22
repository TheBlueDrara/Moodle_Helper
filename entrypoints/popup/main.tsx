import { render } from 'preact';
import { applyLocale } from '../../lib/page';
import { App } from './App';
import './style.css';

applyLocale();
render(<App />, document.getElementById('app')!);
