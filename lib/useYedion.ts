import { useEffect, useState } from 'preact/hooks';
import { useBroken } from './useBroken';
import { YEDION_ORIGIN } from './yedion/yedion';

/** The connection to מידע-נט and what was saved from it. `read` must be a stable function. */
export function useYedion<T>(read: () => Promise<T>) {
  const [state, setState] = useState<T & { access: boolean }>();
  const broke = useBroken();
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const access = await browser.permissions.contains({ origins: [YEDION_ORIGIN] });
      const saved = await read();
      if (active) setState({ ...saved, access });
    };
    const changed = () => void refresh().catch(broke);
    changed();
    browser.storage.onChanged.addListener(changed);
    browser.permissions.onAdded.addListener(changed);
    browser.permissions.onRemoved.addListener(changed);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(changed);
      browser.permissions.onAdded.removeListener(changed);
      browser.permissions.onRemoved.removeListener(changed);
    };
  }, [read, broke]);
  return state;
}

/** Nothing may be awaited before this call, or the click no longer counts. */
export const requestYedion = () => void browser.permissions.request({ origins: [YEDION_ORIGIN] });
