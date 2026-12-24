import { Page } from '../../components/Page';
import { Report } from './Report';

/** `panel`: the side panel, which shows the list only and stays open for hours. */
export function App({ panel }: { panel?: boolean }) {
  return <Page>{(baseUrl) => <Report key={baseUrl} baseUrl={baseUrl} panel={panel} />}</Page>;
}
