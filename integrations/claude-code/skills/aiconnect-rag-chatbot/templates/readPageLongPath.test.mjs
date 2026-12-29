// read_page of the RAG chatbot skill opens a page by the path its index keeps, which the sitemap percent-encodes:
// six characters for one Arabic letter, so a title of 41 Arabic letters makes a path of 258 characters.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildIndex } from './siteIndex.mjs';

// Where a site keeps the files the route imports from its `lib/ai` folder, and where this repository keeps them.
const SITE_FILES = {
  '@/lib/ai/chatPolicy.mjs': '../../aiconnect-hardening/templates/chatPolicy.example.mjs',
  '@/lib/ai/rateLimit.mjs': '../../aiconnect-hardening/templates/rateLimit.mjs',
  '@/lib/ai/siteIndex.mjs': './siteIndex.mjs',
};

test('read_page opens an Arabic page whose path in the index holds 258 characters', async (t) => {
  const url = new URL('/blog/كيف-تختار-شركة-الشحن-المناسبة-لمتجرك-الإلكتروني', 'https://shop.example').pathname;
  const folder = await mkdtemp(join(tmpdir(), 'rag-chatbot-'));
  await mkdir(join(folder, 'data'));
  const page = { url, title: 'كيف تختار شركة الشحن', text: 'التوصيل خلال يومين.' };
  await writeFile(join(folder, 'data', 'site-index.json'), JSON.stringify(buildIndex([page])));
  const hooks = registerHooks({
    resolve: (specifier, context, nextResolve) => (SITE_FILES[specifier]
      ? { url: new URL(SITE_FILES[specifier], import.meta.url).href, shortCircuit: true }
      : nextResolve(specifier, context)),
  });
  const startFolder = process.cwd();
  t.after(async () => {
    process.chdir(startFolder);
    hooks.deregister();
    await rm(folder, { recursive: true, force: true });
  });
  // The route reads the index from the folder the site runs in, once, when it loads.
  process.chdir(folder);
  const { POST } = await import('./mcp-route.ts');
  const response = await POST(new globalThis.Request('https://shop.example/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read_page', arguments: { path: url } },
    }),
  }));
  const data = (await response.text()).split('\n').find((line) => line.startsWith('data:'));
  const { result } = JSON.parse(data.slice('data:'.length));
  assert.equal(url.length, 258);
  assert.ok(!result.isError, result.content[0].text);
  assert.equal(JSON.parse(result.content[0].text).text, page.text);
});
