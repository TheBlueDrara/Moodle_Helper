/* global document, localStorage, addEventListener */
// Dark mode as chosen in the settings (docs/THEME.md). A classic script in the head of each page, so
// that it runs before the first paint. Anything but 'dark' or 'light' follows the computer.
(() => {
  const apply = () => {
    let theme;
    try {
      theme = localStorage.getItem('theme');
    } catch {
      // As the computer.
    }
    document.documentElement.style.colorScheme = theme === 'dark' || theme === 'light' ? theme : '';
  };
  apply();
  // Another page of the extension changed it; the settings page sends the same event to itself.
  addEventListener('storage', (event) => {
    if (event.key === 'theme' || event.key === null) apply();
  });
})();
