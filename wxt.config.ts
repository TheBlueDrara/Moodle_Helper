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
    permissions: ['storage', 'alarms', 'notifications', 'scripting'],
    // Requested at setup for the single Moodle origin only (M2).
    optional_host_permissions: ['https://*/*'],
    // Tests can't click Chrome's permission prompt, so the test build already has access.
    ...(mode === 'e2e' && {
      host_permissions: ['https://moodle.test/*', 'https://wwwi.colman.ac.il/*'],
    }),
  }),
});
