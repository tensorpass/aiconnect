// Unit tests of the chat completions request as the wallet reads it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openAiChat } from './openAiChat.ts';

const URL_CHAT = new URL('https://api.openai.com/v1/chat/completions');
const TOOLS = ['search', 'reserve'].map((name) => ({ type: 'function', function: { name } }));

function readAllowed(allowedTools: Record<string, unknown>) {
  const body = {
    messages: [{ role: 'user', content: 'Find me a book' }],
    tools: TOOLS,
    tool_choice: { type: 'allowed_tools', allowed_tools: allowedTools },
  };
  return openAiChat.read(body, URL_CHAT).request;
}

test('allowed_tools offers the model only the functions it names', () => {
  const one = readAllowed({ mode: 'required', tools: [{ type: 'function', function: { name: 'reserve' } }] });
  assert.deepEqual(one.tools?.map((tool) => tool.name), ['reserve']);
  assert.deepEqual(one.options?.toolChoice, { name: 'reserve' });
});

test('an allowed_tools choice the wallet cannot honour is refused with a 400 that says why', () => {
  const search = { type: 'function', function: { name: 'search' } };
  const refusals: [Record<string, unknown>, string][] = [
    [{ mode: 'auto', tools: [{ type: 'function', function: { name: 'cancel' } }] },
      'The allowed tools name cancel, which the request does not declare'],
    [{ mode: 'required', tools: [search, { type: 'function', function: { name: 'cancel' } }] },
      'The allowed tools name cancel, which the request does not declare'],
    [{ mode: 'auto', tools: [{ type: 'custom', custom: { name: 'grammar' } }] },
      'AI Wallet does not take custom tools in allowed_tools'],
    [{ mode: 'auto', tools: [{ type: 'function', function: {} }] },
      'AI Wallet does not take a function without a name in allowed_tools'],
    [{ mode: 'auto', tools: [] }, 'AI Wallet does not take allowed_tools without a function'],
    [{ mode: 'none', tools: [search] }, 'AI Wallet does not take the none mode of allowed_tools'],
    [{ tools: [search] }, 'AI Wallet does not take the missing mode of allowed_tools'],
  ];
  for (const [allowedTools, message] of refusals) {
    assert.throws(() => readAllowed(allowedTools), { status: 400, message }, JSON.stringify(allowedTools));
  }
});
