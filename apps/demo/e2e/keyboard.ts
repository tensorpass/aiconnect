// macOS WebKit uses Option with Tab to include buttons and links in keyboard navigation.

import type { Page } from '@playwright/test';

export function pressTab(page: Page, backwards = false) {
  const key = backwards ? 'Shift+Tab' : 'Tab';
  const macWebKit = process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit';
  return page.keyboard.press(macWebKit ? 'Alt+' + key : key);
}
