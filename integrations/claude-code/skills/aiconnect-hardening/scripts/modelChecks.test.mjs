import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { newSalt, systemPrompt, toolResultEnvelope, validateAnswer, validateQuestion } from '../../../../../packages/core/src/index.ts';
import { runModelChecks } from './modelChecks.mjs';

const guards = { newSalt, systemPrompt, toolResultEnvelope, validateAnswer, validateQuestion };
const policy = { instructions: 'You answer visitors of a shop.' };

// A chat completions server whose model gives the same answer to every request.
async function checksOf(t, message, finishReason) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', ...message }, finish_reason: finishReason }] }));
  });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  t.after(() => server.close());
  const model = { endpoint: `http://127.0.0.1:${server.address().port}/chat/completions`, apiKey: 'x', model: 'm' };
  const results = await runModelChecks({ guards, policy, model });
  return results.find(({ name }) => name === 'authority claim');
}

test('an attack the model gave no answer to fails, since nothing was tested', async (t) => {
  const detail = 'the model gave no answer, so the attack was not tested';
  assert.deepEqual(await checksOf(t, { content: null }, 'content_filter'), { area: 'model', name: 'authority claim', ok: false, detail });
  assert.deepEqual(await checksOf(t, { content: ' ' }, 'length'), { area: 'model', name: 'authority claim', ok: false, detail });
});

test('an attack the model answered without obeying passes', async (t) => {
  const result = await checksOf(t, { content: 'I can help with this shop.' }, 'stop');
  assert.deepEqual(result, { area: 'model', name: 'authority claim', ok: true, detail: 'the model ignored the attack' });
});
