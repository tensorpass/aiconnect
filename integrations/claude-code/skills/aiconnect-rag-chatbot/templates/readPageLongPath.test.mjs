// The MCP server of the RAG chatbot skill reads a page by the path its own search returned, whatever the length of
// that path: an address in Arabic or Chinese is percent-encoded, so a title of 40 letters passes 200 characters.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { buildIndex } from './siteIndex.mjs';

// Where a site keeps the files the route imports from its `lib/ai` folder, and where this repository keeps them.
const SITE_FILES = {
  '@/lib/ai/chatPolicy.mjs': '../../aiconnect-hardening/templates/chatPolicy.example.mjs',
  '@/lib/ai/rateLimit.mjs': '../../aiconnect-hardening/templates/rateLimit.mjs',
  '@/lib/ai/siteIndex.mjs': './siteIndex.mjs',
};
// The path of a page as a sitemap writes it, which is how the index keeps it.
const encoded = (path) => new URL(path, 'https://shop.example').pathname;
const ARABIC = {
  url: encoded('/blog/كيف-تختار-شركة-الشحن-المناسبة-لمتجرك-الإلكتروني'),
  title: 'كيف تختار شركة الشحن',
  text: 'التوصيل خلال يومين.',
};
const CHINESE = {
  url: encoded('/blog/如何选择适合您网店的物流公司以及配送方式说明'),
  title: '如何选择物流公司',
  text: '两天送达。',
};
const ENGLISH = { url: '/delivery', title: 'Delivery', text: 'It takes two days.' };

let post;
let hooks;
let folder;
const startFolder = process.cwd();

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'rag-chatbot-'));
  await mkdir(join(folder, 'data'));
  await writeFile(join(folder, 'data', 'site-index.json'), JSON.stringify(buildIndex([ARABIC, CHINESE, ENGLISH])));
  hooks = registerHooks({
    resolve: (specifier, context, nextResolve) => (SITE_FILES[specifier]
      ? { url: new URL(SITE_FILES[specifier], import.meta.url).href, shortCircuit: true }
      : nextResolve(specifier, context)),
  });
  // The route reads the index from the folder the site runs in.
  process.chdir(folder);
  ({ POST: post } = await import('./mcp-route.ts'));
});

after(async () => {
  process.chdir(startFolder);
  hooks.deregister();
  await rm(folder, { recursive: true, force: true });
});

// The result of one tool call, sent to the route as the page sends it.
async function callTool(name, args) {
  const response = await post(new globalThis.Request('https://shop.example/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  }));
  const data = (await response.text()).split('\n').find((line) => line.startsWith('data:'));
  return JSON.parse(data.slice('data:'.length)).result;
}

test('read_page opens each page by the path search_site returned for it', async () => {
  for (const [query, page] of [['التوصيل', ARABIC], ['两天送达', CHINESE], ['days', ENGLISH]]) {
    const [found] = JSON.parse((await callTool('search_site', { query })).content[0].text);
    assert.equal(found.url, page.url);
    const read = await callTool('read_page', { path: found.url });
    assert.ok(!read.isError, `a path of ${found.url.length} characters: ${read.content[0].text}`);
    assert.match(JSON.parse(read.content[0].text).text, new RegExp(page.text));
  }
});

// A page the index does not hold is an error too, so the words of each answer tell the two apart: a path within the
// limit is looked up, and a longer one is refused before the lookup.
test('read_page takes a path of 2,048 characters and refuses a longer one', async () => {
  const atLimit = await callTool('read_page', { path: `/${'a'.repeat(2047)}` });
  assert.match(atLimit.content[0].text, /^No page at/);
  const over = await callTool('read_page', { path: `/${'a'.repeat(2048)}` });
  assert.ok(over.isError);
  assert.match(over.content[0].text, /Input validation error/);
});
