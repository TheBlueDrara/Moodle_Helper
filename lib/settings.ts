import { normalizeMoodleUrl, originPattern } from './moodle/moodleUrl';

export type SaveResult = 'saved' | 'invalid' | 'notHttps' | 'notCollege' | 'denied';

export async function getBaseUrl(): Promise<string | undefined> {
  const { baseUrl } = await browser.storage.local.get('baseUrl');
  return typeof baseUrl === 'string' ? baseUrl : undefined;
}

export async function remindersEnabled(): Promise<boolean> {
  const { reminders } = await browser.storage.local.get('reminders');
  return reminders !== false;
}

export const REMINDER_DAYS = [1, 2, 3, 5, 7];

/** The saved value when it is one of the allowed ones. */
async function choice(key: string, allowed: number[], fallback: number): Promise<number> {
  const { [key]: saved } = await browser.storage.local.get(key);
  return allowed.find((value) => value === saved) ?? fallback;
}

/** How long before a deadline the reminder comes. */
export const reminderDays = () => choice('reminderDays', REMINDER_DAYS, 3);

export const CHECK_MINUTES = [15, 30, 60, 180];

/** How often Moodle is checked while nothing is pressed. */
export const checkMinutes = () => choice('checkMinutes', CHECK_MINUTES, 30);

export async function gradeAlertsEnabled(): Promise<boolean> {
  const { gradeAlerts } = await browser.storage.local.get('gradeAlerts');
  return gradeAlerts !== false;
}

export function hasAccess(baseUrl: string): Promise<boolean> {
  return browser.permissions.contains({ origins: [originPattern(baseUrl)] });
}

/** Must be called directly from a click: Chrome only shows the permission prompt then. */
export async function saveMoodleUrl(input: string): Promise<SaveResult> {
  const result = normalizeMoodleUrl(input);
  if (!result.ok) return result.error;
  const pattern = originPattern(result.baseUrl);
  // Nothing may be awaited before this call, or the click no longer counts.
  if (!(await browser.permissions.request({ origins: [pattern] }))) return 'denied';

  const previous = await getBaseUrl();
  await browser.storage.local.set({ baseUrl: result.baseUrl });
  if (previous && originPattern(previous) !== pattern) {
    await browser.permissions.remove({ origins: [originPattern(previous)] });
  }
  return 'saved';
}
