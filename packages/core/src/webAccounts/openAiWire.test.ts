// The tool names a web account writes on the wire, against a provider that refuses the names Claude and Bedrock refuse:
// which names change, that each keeps one form through a conversation, and that the site sees its own.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from '../toolLoop.ts';
import type { ToolSource } from '../types.ts';
import { webSession } from './openAiCompatibleSession.ts';
import type { HttpFetch } from './openAiCompatibleSession.ts';

function stream(delta: object, finish: string): Response {
  const event = { choices: [{ delta, finish_reason: finish }] };
  return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`);
}

function session(fetch: HttpFetch) {
  return webSession({
    providerId: 'openrouter',
    providerName: 'OpenRouter',
    model: 'openrouter/auto',
    endpoint: 'https://openrouter.test/v1/chat/completions',
    credential: async () => ({ account: 'openrouter', key: 'key-1' }),
    renew: async () => null,
    onRefused: () => undefined,
    fetch,
  });
}

// What a request sends that holds tool names.
interface Body {
  tools: { function: { name: string } }[];
  tool_choice?: { function: { name: string } };
  messages: { tool_calls?: { function: { name: string } }[] }[];
}

// A provider that takes a tool name as Claude does, '^[a-zA-Z0-9_-]{1,128}$', and no longer than Bedrock's 64
// characters. Its first answer calls the first tool it was offered, and its later ones end in text.
function strictNames(): { fetch: HttpFetch; bodies: Body[] } {
  const bodies: Body[] = [];
  return {
    bodies,
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init.body)) as Body;
      bodies.push(body);
      const names = [
        ...body.tools.map((tool) => tool.function.name),
        ...body.messages.flatMap((message) => (message.tool_calls ?? []).map((call) => call.function.name)),
        ...(body.tool_choice ? [body.tool_choice.function.name] : []),
      ];
      if (names.some((name) => !/^[a-zA-Z0-9_-]{1,128}$/.test(name) || name.length > 64)) {
        return Response.json({ error: { message: 'tool name refused', code: 400 } }, { status: 400 });
      }
      const call = { index: 0, id: 'call_1', function: { name: names[0], arguments: '{}' } };
      return bodies.length === 1
        ? stream({ tool_calls: [call] }, 'tool_calls')
        : stream({ content: 'Read Piranesi.' }, 'stop');
    },
  };
}

test('a tool named as MCP allows and a provider refuses runs under its own name over two steps', async () => {
  const { fetch } = strictNames();
  const ran: string[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'catalog.search', inputSchema: { type: 'object' } }],
    callTool: async (name) => {
      ran.push(name);
      return 'Piranesi';
    },
  };
  const added = await runConversation({
    session: session(fetch), tools, messages: [{ role: 'user', content: 'A calm book' }],
  });
  assert.deepEqual(ran, ['catalog.search']);
  assert.deepEqual(added[1], { role: 'tool', toolCallId: 'call_1', name: 'catalog.search', content: 'Piranesi' });
});

test('a refused name has one form on the wire, and a name every provider takes goes as it is', async () => {
  const { fetch, bodies } = strictNames();
  const long = 'a'.repeat(70);
  const offered = ['catalog.search', 'catalog_search', long, `${long}b`, '2fa-check', 'Find_2-books', '_find'];
  const tools = offered.map((name) => ({ name, inputSchema: { type: 'object' } }));
  const chat = session(fetch).chat;
  const first = await chat({ messages: [{ role: 'user', content: 'A calm book' }], tools });
  assert.equal(first.message.toolCalls?.[0].name, 'catalog.search');
  // The next question offers one tool fewer, and the history still names it.
  await chat({
    messages: [
      { role: 'user', content: 'A calm book' },
      first.message,
      {
        role: 'tool', toolCallId: 'call_1', name: 'catalog.search',
        content: [{ type: 'image', url: 'data:image/png;base64,AA==' }],
      },
    ],
    tools: tools.slice(1),
    options: { toolChoice: { name: long } },
  });
  const namesOf = (body: Body) => body.tools.map((tool) => tool.function.name);
  const sent = namesOf(bodies[0]);
  assert.equal(new Set(sent).size, offered.length);
  assert.ok(sent.every((name) => /^\D/.test(name)), sent.join());
  assert.deepEqual([sent[1], sent[5], sent[6]], ['catalog_search', 'Find_2-books', '_find']);
  assert.deepEqual(namesOf(bodies[1]), sent.slice(1));
  assert.deepEqual(bodies[1].tool_choice, { type: 'function', function: { name: sent[2] } });
  const history = JSON.stringify(bodies[1].messages);
  assert.ok(history.includes(`"name":"${sent[0]}"`));
  assert.ok(history.includes(`The images the tool ${sent[0]} returned`));
});
