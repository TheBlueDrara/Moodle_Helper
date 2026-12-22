export const t = (key: string) => browser.i18n.getMessage(key as never);

/** Match the page's language and direction to the messages Chrome picked. */
export function applyLocale() {
  document.documentElement.lang = t('lang');
  document.documentElement.dir = t('dir');
}
