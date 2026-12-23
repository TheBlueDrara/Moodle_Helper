import { Page } from '../../components/Page';
import { Report } from './Report';

export function App() {
  return <Page>{(baseUrl) => <Report key={baseUrl} baseUrl={baseUrl} />}</Page>;
}
