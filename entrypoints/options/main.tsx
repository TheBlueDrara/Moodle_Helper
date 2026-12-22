import { render } from 'preact';
import { applyLocale } from '../../lib/page';
import { Options } from './Options';
import './style.css';

applyLocale();
render(<Options />, document.getElementById('app')!);
