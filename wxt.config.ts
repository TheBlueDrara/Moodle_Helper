import { defineConfig } from 'wxt';

export default defineConfig({
  // JSX for Preact, without its Vite plugin: the plugin's dev extras are not used.
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
    // As minimum_chrome_version. An older target rewrites light-dark() into a media query, which
    // follows the computer past the choice of dark mode.
    build: { cssTarget: 'chrome123' },
  }),
  // The user opens their own Chrome and loads .output/chrome-mv3-dev unpacked (WSL has no browser).
  webExt: { disabled: true },
  manifest: ({ mode, command }) => ({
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
    // Chrome itself refuses any other address, so nothing can be sent elsewhere, even by a mistake in
    // the code. `npm run dev` needs its own server.
    ...(command === 'build' && {
      content_security_policy: {
        extension_pages: [
          "default-src 'self'",
          "connect-src 'self' https://*.colman.ac.il:*",
          // The contact form of מידע-נט, which the college passes on to other addresses of its own.
          'form-action https://*.colman.ac.il:*',
          "object-src 'none'",
          "base-uri 'none'",
          "frame-ancestors 'none'",
        ].join('; '),
      },
    }),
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
