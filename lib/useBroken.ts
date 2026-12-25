import { useCallback, useState } from 'preact/hooks';

/**
 * Hands a failed load from storage to the page's error boundary, or the page says "loading" for ever.
 */
export function useBroken() {
  const [broken, setBroken] = useState<{ error: unknown }>();
  if (broken) throw broken.error;
  return useCallback((error: unknown) => setBroken({ error }), []);
}
