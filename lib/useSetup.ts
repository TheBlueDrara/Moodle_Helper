import { useEffect, useState } from 'preact/hooks';
import { getBaseUrl, hasAccess } from './settings';
import { useBroken } from './useBroken';

export type Setup =
  | { state: 'loading' }
  | { state: 'unset' }
  | { state: 'noAccess'; baseUrl: string }
  | { state: 'ready'; baseUrl: string };

async function readSetup(): Promise<Setup> {
  const baseUrl = await getBaseUrl();
  if (!baseUrl) return { state: 'unset' };
  return { state: (await hasAccess(baseUrl)) ? 'ready' : 'noAccess', baseUrl };
}

/** Current setup, kept up to date when the address or Chrome's site access changes. */
export function useSetup(): Setup {
  const [setup, setSetup] = useState<Setup>({ state: 'loading' });
  const broke = useBroken();
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void readSetup().then((next) => {
        if (active) setSetup(next);
      }, broke);
    };
    refresh();
    browser.storage.onChanged.addListener(refresh);
    browser.permissions.onAdded.addListener(refresh);
    browser.permissions.onRemoved.addListener(refresh);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(refresh);
      browser.permissions.onAdded.removeListener(refresh);
      browser.permissions.onRemoved.removeListener(refresh);
    };
  }, [broke]);
  return setup;
}
