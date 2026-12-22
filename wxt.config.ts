import preact from '@preact/preset-vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  vite: () => ({ plugins: [preact()] }),
  // The user opens their own Chrome and loads .output/chrome-mv3-dev unpacked (WSL has no browser).
  webExt: { disabled: true },
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'he',
    permissions: ['storage', 'alarms', 'notifications'],
    // Requested at setup for the single Moodle origin only (M2).
    optional_host_permissions: ['https://*/*'],
  },
});
