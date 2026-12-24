// A visitor on Windows with Excel installed attaches a CSV file, which the browser types as an Excel sheet. The file
// joins the question whether the visitor picks it or drags it, since its name says it is a CSV file.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const EXCEL = 'application/vnd.ms-excel';

// Drags one file over the chat and says what the module answers: the state of its drop zone and the drop effect. The
// browser fires no drop on an effect of `none`, so the file is dropped only on another one.
function dragFile(page: Page, name: string, type: string) {
  return page.locator('.aic-drop-area').evaluate(async (area, file) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['title,copies\nPiranesi,2\n'], file.name, { type: file.type }));
    // Outside a real drag the browser ignores what the page writes to `dropEffect`, so the test keeps it.
    Object.defineProperty(dataTransfer, 'dropEffect', { value: 'none', writable: true });
    const fire = (event: string) => area.dispatchEvent(
      new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer }));
    fire('dragenter');
    await new Promise((resolve) => setTimeout(resolve, 100));
    const state = area.querySelector<HTMLElement>('.aic-drop')?.dataset.state;
    fire('dragover');
    const effect = dataTransfer.dropEffect;
    fire(effect === 'none' ? 'dragleave' : 'drop');
    return { state, effect };
  }, { name, type });
}

test('a CSV file typed as an Excel sheet joins the question when it is picked', async ({ page }) => {
  await page.goto('/?module=inline&attachments');
  await page.locator('.aic-composer input[type="file"]').setInputFiles({
    name: 'orders.csv', mimeType: EXCEL, buffer: Buffer.from('title,copies\nPiranesi,2\n'),
  });
  await expect(page.locator('.aic-chip')).toHaveCount(1);
});

test('a CSV file typed as an Excel sheet joins the question when it is dropped', async ({ page }) => {
  await page.goto('/?module=inline&attachments');
  expect(await dragFile(page, 'orders.csv', EXCEL)).toEqual({ state: 'accepted', effect: 'copy' });
  await expect(page.locator('.aic-chip')).toHaveCount(1);
});

test('a dropped Excel sheet is refused by its name, and a ZIP file while it is dragged', async ({ page }) => {
  await page.goto('/?module=inline&attachments');
  await dragFile(page, 'orders.xls', EXCEL);
  await expect(page.locator('.aic-chip')).toHaveCount(0);
  expect(await dragFile(page, 'orders.zip', 'application/zip')).toEqual({ state: 'refused', effect: 'none' });
});
