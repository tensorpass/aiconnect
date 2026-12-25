// Supply a test microphone for dictation without prompting for access to a real device.

import { test as base } from './mobileTest.ts';

export const test = base.extend({
  launchOptions: [async ({ browserName }, run) => {
    switch (browserName) {
      case 'chromium':
        await run({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
        break;
      case 'firefox':
        // Firefox's Playwright backend cannot grant microphone permission directly.
        await run({ firefoxUserPrefs: {
          'media.navigator.streams.fake': true,
          'media.navigator.permission.disabled': true,
        } });
        break;
      case 'webkit':
        await run({});
        break;
    }
  }, { scope: 'worker' }],
  permissions: async ({ browserName }, run) => {
    await run(browserName === 'firefox' ? [] : ['microphone']);
  },
});
