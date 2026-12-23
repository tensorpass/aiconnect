// Numeric character references in a page must not stop the rag-chatbot index. HTML replaces zero, a surrogate
// and a number past Unicode with U+FFFD; String.fromCodePoint throws past Unicode, which used to fail the build.

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { collectPages, htmlToText, pageTitle } from '../templates/collectPages.mjs';

const ORIGIN = 'https://help.example';
const siteFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/sitemap.xml')) {
      return new Response(`<loc>${ORIGIN}/pricing</loc><loc>${ORIGIN}/ok</loc>`);
    }
    if (String(url).endsWith('/pricing')) {
      return new Response('<h1>Price &#x110000; list</h1><p>Was &#1114112; now 12.</p>');
    }
    return new Response('<h1>Hours</h1><p>Open &amp; calm.</p>');
  };
});

afterEach(() => {
  globalThis.fetch = siteFetch;
});

test('a numeric reference past Unicode is U+FFFD and does not throw', () => {
  assert.equal(htmlToText('<p>Was &#x110000; now 12.</p>'), `Was ${'\uFFFD'} now 12.`);
  assert.equal(htmlToText('<p>Was &#1114112; now 12.</p>'), `Was ${'\uFFFD'} now 12.`);
  assert.equal(pageTitle('<h1>Price &#xD800; list</h1>'), `Price ${'\uFFFD'} list`);
});

test('named entities and a valid numeric reference still decode', () => {
  assert.equal(htmlToText('<p>A &amp; B &#38; C</p>'), 'A & B & C');
});

test('a page with a reference past Unicode is still indexed, with the other pages', async () => {
  const pages = await collectPages({ sitemapUrl: `${ORIGIN}/sitemap.xml`, origin: ORIGIN });
  assert.deepEqual(pages.map((page) => page.url), ['/pricing', '/ok']);
  assert.equal(pages[0].title, `Price ${'\uFFFD'} list`);
  assert.match(pages[0].text, /Was \uFFFD now 12/);
  assert.equal(pages[1].title, 'Hours');
  assert.match(pages[1].text, /Open & calm/);
});
