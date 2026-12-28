// The visitor reloads the page while the shop's MCP server runs a tool as a task, and the new page's tool list fails
// with a 503. The task ends on the server all the same, so Try again, or one more reload, must give the model the
// task's result, with the tool run once. So must a reload once the page has the result and its run could not read it
// yet, since the tool list still loads or the approval card of the call waits. The task server of the core's tests
// runs beside this test, the page holds the built Web Components with a `McpToolSource` of the site's own, and a
// played wallet repeats the result it reads.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page, Request } from '@playwright/test';
import { listening, modernTaskServer } from '../../../packages/core/src/mcpTasks/taskServers.testing.ts';

const DIST = fileURLToPath(new URL('../../../packages/elements/dist/', import.meta.url));
const RESULT = 'Report: 12 pages';
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Reports</title><body>
<script src="/built/aiconnect-elements.js"></script>
<script type="module">
  import { McpToolSource } from '/built/aiconnect-mcp.js';
  const chat = document.createElement('aiconnect-chat');
  chat.tools = new McpToolSource('/reports/mcp', 'reports', { announce: false });
  chat.setAttribute('variant', 'inline');
  if (location.search === '?approval=ask') {
    chat.setAttribute('approval', 'ask');
  }
  chat.setAttribute('system', 'You build reports.');
  document.body.append(chat);
</script></body></html>`;

// The site on an origin of its own: its page, its scripts, and its MCP server, whose tool list answers 503 while
// `site.listFails` is set and waits for `site.listHeld`.
async function serveSite() {
  const tasks = modernTaskServer();
  const site = { listFails: false, failedLists: 0, listHeld: Promise.resolve(), heldLists: 0 };
  const http = createServer(async (request, response) => {
    if (request.headers['mcp-method'] === 'tools/list') {
      site.heldLists += 1;
      await site.listHeld;
      if (request.destroyed) {
        return;
      }
    }
    if (request.url?.startsWith('/reports.html')) {
      response.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    } else if (request.url === '/reports/mcp' && site.listFails && request.headers['mcp-method'] === 'tools/list') {
      site.failedLists += 1;
      response.writeHead(503).end('Service Unavailable');
    } else if (request.url === '/reports/mcp') {
      tasks.http.emit('request', request, response);
    } else if (request.url?.startsWith('/built/aiconnect-')) {
      const script = await readFile(`${DIST}${request.url.slice('/built/'.length)}`);
      response.writeHead(200, { 'content-type': 'text/javascript' }).end(script);
    } else {
      response.writeHead(404).end();
    }
  });
  const closing: (() => void)[] = [];
  const { origin } = new URL(await listening(http, { after: (close) => closing.push(close) }));
  return { site, tasks, page: `${origin}/reports.html`, close: () => closing.forEach((close) => close()) };
}

// A connected wallet whose model asks for the report, then repeats the last tool result it reads.
async function playWallet(page: Page) {
  await page.addInitScript(() => {
    interface PlayedMessage { role: string; content: unknown }
    const model = 'claude-test';
    Object.assign(window, {
      aiwallet: {
        isAIWallet: true,
        host: 'extension',
        onLink: () => () => undefined,
        request: async (method: string, params: { messages: PlayedMessage[] }, onEvent?: (event: unknown) => void) => {
          if (method === 'status' || method === 'connect') {
            return { connected: true, providerName: 'Claude', model };
          }
          if (method !== 'chat') {
            return {};
          }
          const result = params.messages.findLast((message) => message.role === 'tool');
          if (!result) {
            const toolCalls = [{ id: 'r1', name: 'report', arguments: {} }];
            return { message: { role: 'assistant', content: '', toolCalls }, finishReason: 'toolCalls', model };
          }
          const content = `I read: ${String(result.content).replace(/<[^>]+>/g, '').trim()}`;
          onEvent?.({ kind: 'start', providerName: 'Claude', model });
          onEvent?.({ kind: 'text', delta: content });
          return { message: { role: 'assistant', content }, finishReason: 'stop', model };
        },
      },
    });
  });
}

const taskKept = (page: Page) => page.evaluate(
  () => Object.keys(sessionStorage).some((key) => key.startsWith('aiconnect:task:')),
);

for (const next of ['Try again', 'one more reload'] as const) {
  test(`${next} gives the result of a task whose page could not load its tool list`, async ({ page }) => {
    const { site, tasks, page: address, close } = await serveSite();
    try {
      await playWallet(page);
      await page.goto(address);
      const chat = page.locator('aiconnect-chat');
      await chat.getByRole('textbox', { name: 'Ask a question' }).fill('Build the report');
      await chat.getByRole('button', { name: 'Send' }).click();
      await expect.poll(() => taskKept(page)).toBe(true);

      site.listFails = true;
      await page.reload();
      const retry = chat.locator('.aic-error').getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      expect(site.failedLists).toBeGreaterThan(0);
      site.listFails = false;
      tasks.finish(RESULT);

      await (next === 'Try again' ? retry.click() : page.reload());
      await expect(chat.locator('.aic-answer').last()).toContainText(`I read: ${RESULT}`);
      expect(tasks.runs()).toBe(1);
      expect(tasks.cancels()).toEqual([]);
      expect(await taskKept(page)).toBe(false);
    } finally {
      close();
    }
  });
}

for (const wait of ['tool list', 'approval card'] as const) {
  test(`a reload while the ${wait} waits keeps a result the page has and has not read`, async ({ page }) => {
    const { site, tasks, page: address, close } = await serveSite();
    let openList = () => {};
    try {
      await playWallet(page);
      await page.goto(wait === 'approval card' ? `${address}?approval=ask` : address);
      const chat = page.locator('aiconnect-chat');
      const card = chat.locator('.aic-approval[data-state="pending"]');
      const approve = card.getByRole('button', { name: 'Approve', exact: true });
      await chat.getByRole('textbox', { name: 'Ask a question' }).fill('Build the report');
      await chat.getByRole('button', { name: 'Send' }).click();
      if (wait === 'approval card') {
        await approve.click();
      }
      await expect.poll(() => taskKept(page)).toBe(true);

      if (wait === 'tool list') {
        site.listHeld = new Promise((resolve) => {
          openList = resolve;
        });
      }
      const lists = site.heldLists;
      // The page closes its subscription to the task once it has read the result there.
      const listens = (request: Request) => request.headers()['mcp-method'] === 'subscriptions/listen';
      const following = page.waitForResponse((response) => listens(response.request()));
      await page.reload();
      await following;
      if (wait === 'approval card') {
        await expect(approve).toBeVisible();
      } else {
        await expect.poll(() => site.heldLists).toBeGreaterThan(lists);
      }
      const arrived = Promise.race([
        page.waitForEvent('requestfailed', listens), page.waitForEvent('requestfinished', listens),
      ]);
      tasks.finish(RESULT);
      await arrived;
      await page.evaluate(() => new Promise((resolve) => {
        setTimeout(resolve);
      }));

      await page.reload();
      openList();
      if (wait === 'approval card') {
        await approve.click();
      }
      await expect(chat.locator('.aic-answer').last()).toContainText(`I read: ${RESULT}`);
      expect(tasks.runs()).toBe(1);
      expect(tasks.cancels()).toEqual([]);
      expect(await taskKept(page)).toBe(false);
    } finally {
      openList();
      close();
    }
  });
}
