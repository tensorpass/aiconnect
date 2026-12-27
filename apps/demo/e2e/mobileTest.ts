// Emulate phone layouts and touch on each engine, using the project browser for every device.

import { devices, test as base } from '@playwright/test';

export const test = base.extend<{ mobileEmulation: boolean }>({
  mobileEmulation: [false, { option: true }],
  // Firefox supports a narrow viewport and touch, but not Playwright's mobile emulation flag.
  isMobile: async ({ browserName, mobileEmulation }, run) => {
    await run(browserName !== 'firefox' && mobileEmulation);
  },
});

// Take only the device properties the demo reads. Spreading a device would also select its browser.
export function phone(device: typeof devices['iPhone 15'], userAgent = device.userAgent) {
  return {
    userAgent, viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor,
    mobileEmulation: device.isMobile, hasTouch: device.hasTouch,
  };
}
