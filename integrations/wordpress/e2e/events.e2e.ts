// When and where an event of The Events Calendar takes place and what it costs, in the MCP tools, as its page shows
// them. scripts/e2e.sh runs this file last, with WP_EVENTS set, once it has installed The Events Calendar and added
// the Harbour Jazz events. Their pages are published on the day of the run, which is no event's date.

import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

const MCP_URL = 'http://localhost:5046/wp-json/aiconnect/v1/mcp';

type Entry = Record<string, unknown>;

async function callMcp(request: APIRequestContext, method: string, params: Entry = {}): Promise<Entry> {
  const response = await request.post(MCP_URL, { data: { jsonrpc: '2.0', id: 1, method, params } });
  expect(response.ok()).toBeTruthy();
  return (await response.json() as { result: Entry }).result;
}

async function callTool(request: APIRequestContext, name: string, args: Entry): Promise<unknown> {
  const { content } = await callMcp(request, 'tools/call', { name, arguments: args });
  return JSON.parse((content as { text: string }[])[0].text);
}

// What an entry says of the event's time, venue and cost, and its date if it still gives one.
function eventFields({ date, starts, ends, venue, cost }: Entry): Entry {
  return Object.fromEntries(
    Object.entries({ date, starts, ends, venue, cost }).filter(([, value]) => value !== undefined),
  );
}

test.beforeEach(() => {
  test.skip(!process.env.WP_EVENTS, 'scripts/e2e.sh runs these tests once it has installed The Events Calendar');
});

test('an event gives the time, venue and cost its page shows, not the day it was published', async ({ request }) => {
  const found = await callTool(request, 'search_posts', { query: 'Harbour Jazz', limit: 10 }) as Entry[];
  expect(Object.fromEntries(found.map((entry) => [entry.title, eventFields(entry)]))).toEqual({
    'Harbour Jazz Night': {
      starts: '2031-01-22 19:30 GMT',
      ends: '2031-01-22 22:30 GMT',
      venue: 'Harbour Hall, 12 Quay Street, Bristol, United Kingdom',
      cost: '£15',
    },
    // All day events give days, the last one included.
    'Harbour Jazz Weekend': { starts: '2031-07-11', ends: '2031-07-13' },
    // It ends when it starts, so its page shows no end, and its venue is a draft, which its page leaves out.
    'Harbour Jazz Jam': { starts: '2031-03-05 20:00 +04', cost: 'Free' },
  });

  const night = found.find(({ title }) => title === 'Harbour Jazz Night');
  const event = await callTool(request, 'get_post', { id: night?.id }) as Entry;
  expect(eventFields(event)).toEqual(eventFields(night ?? {}));
  expect(event.content).toBe('Live jazz with the Quay Quartet.');
});

test('a post keeps its date, and the tools say which date is an event\'s', async ({ request }) => {
  const [post] = await callTool(request, 'search_posts', { query: 'starter' }) as Entry[];
  expect(Object.keys(post)).toEqual(['id', 'title', 'url', 'date', 'excerpt']);
  const { tools } = await callMcp(request, 'tools/list') as { tools: { description: string }[] };
  for (const { description } of tools) {
    expect(description).toContain('An event gives starts and ends');
  }
});
