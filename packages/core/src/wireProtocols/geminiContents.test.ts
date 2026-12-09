// Unit tests of the Gemini `generateContent` request as the wallet reads it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiContents } from './geminiContents.ts';

const URL_GENERATE = new URL('https://generativelanguage.googleapis.com/v1beta/models/gemini:generateContent');
const QUESTION = [{ role: 'user', parts: [{ text: 'Find me a book' }] }];

test('a nullable enum keeps null among its values, so the null its type allows passes', () => {
  const { request } = geminiContents.read({
    contents: QUESTION,
    tools: [{ functionDeclarations: [{
      name: 'search',
      parameters: {
        type: 'OBJECT',
        properties: {
          size: { type: 'STRING', nullable: true, enum: ['S', 'M'] },
          genre: { type: 'STRING', enum: ['novel', 'poetry'] },
        },
      },
    }] }],
  }, URL_GENERATE);
  const properties = request.tools?.[0].inputSchema.properties as Record<string, unknown>;
  assert.deepEqual(properties.size, { type: ['string', 'null'], enum: ['S', 'M', null] });
  assert.deepEqual(properties.genre, { type: 'string', enum: ['novel', 'poetry'] });
});

test('allowedFunctionNames offers the model only the functions it names', () => {
  const tools = [{ functionDeclarations: [{ name: 'search' }, { name: 'reserve' }, { name: 'cancel' }] }];
  const read = (functionCallingConfig: Record<string, unknown>) => geminiContents.read(
    { contents: QUESTION, tools, toolConfig: { functionCallingConfig } },
    URL_GENERATE,
  ).request;

  const several = read({ mode: 'ANY', allowedFunctionNames: ['search', 'reserve'] });
  assert.deepEqual(several.tools?.map((tool) => tool.name), ['search', 'reserve']);
  assert.equal(several.options?.toolChoice, 'required');

  const one = read({ mode: 'ANY', allowedFunctionNames: ['cancel'] });
  assert.deepEqual(one.tools?.map((tool) => tool.name), ['cancel']);
  assert.deepEqual(one.options?.toolChoice, { name: 'cancel' });

  const all = read({ mode: 'AUTO' });
  assert.deepEqual(all.tools?.map((tool) => tool.name), ['search', 'reserve', 'cancel']);
});
