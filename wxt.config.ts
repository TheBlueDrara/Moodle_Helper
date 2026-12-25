import preact from '@preact/preset-vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  vite: () => ({ plugins: [preact()] }),
  // The user opens their own Chrome and loads .output/chrome-mv3-dev unpacked (WSL has no browser).
  webExt: { disabled: true },
  manifest: ({ mode }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'he',
    // The first with light-dark(), which the CSS uses.
    minimum_chrome_version: '123',
    permissions: [
      'storage',
      'alarms',
      'notifications',
      'scripting',
      // Names a downloaded video: changes the headers of that one answer.
      'declarativeNetRequestWithHostAccess',
      ...(mode === 'e2e' ? ['downloads'] : []),
    ],
    // Saves the chosen class files together, asked for at the first download of them.
    optional_permissions: mode === 'e2e' ? [] : ['downloads'],
    // Moodle and מידע-נט, each requested only when the user connects it, and the college's video
    // server, at the first download.
    optional_host_permissions: [
      'https://*.colman.ac.il/*',
      'https://colmanstreaming.openapp.co.il/*',
    ],
    // Tests can't click Chrome's permission prompt, so the test build already has access.
    ...(mode === 'e2e' && {
      host_permissions: [
        'https://mock.colman.ac.il/*',
        'https://wwwi.colman.ac.il/*',
        'https://colmanstreaming.openapp.co.il/*',
      ],
    }),
  }),
});
