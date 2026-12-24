export const DEFAULT_MOODLE_URL = 'https://moodle.colman.ac.il';

export type MoodleUrlResult =
  { ok: true; baseUrl: string } | { ok: false; error: 'invalid' | 'notHttps' | 'notCollege' };

// First path segments of Moodle's own pages, so pasting any Moodle page address works.
const MOODLE_SEGMENTS = new Set(
  'my course login calendar grade mod message user lib admin auth index.php'.split(' '),
);

/** Reduces user input to the site's base: https origin plus an optional sub-path, no trailing slash. */
export function normalizeMoodleUrl(input: string): MoodleUrlResult {
  const text = input.trim();
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, error: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, error: 'notHttps' };
  // A wildcard host would turn the permission request into one for many sites.
  if (!/^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(url.hostname) || url.username || url.password) {
    return { ok: false, error: 'invalid' };
  }
  // The manifest allows no other site, so Chrome would refuse the request.
  if (!/(^|\.)colman\.ac\.il$/.test(url.hostname)) return { ok: false, error: 'notCollege' };
  const segments = url.pathname.split('/').filter(Boolean);
  const end = segments.findIndex((s) => MOODLE_SEGMENTS.has(s.toLowerCase()));
  const path = (end === -1 ? segments : segments.slice(0, end)).map((s) => `/${s}`).join('');
  return { ok: true, baseUrl: url.origin + path };
}

/** Permission pattern for the single host behind a base URL. */
export function originPattern(baseUrl: string): string {
  return `https://${new URL(baseUrl).hostname}/*`;
}
