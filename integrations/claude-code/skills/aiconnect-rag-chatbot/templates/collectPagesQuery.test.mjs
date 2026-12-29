// Pages a site tells apart by their query string alone, such as /product?id=1 and /product?id=2, each reach the index
// with their own text and the address that opens them. The sitemaps a sitemap index lists are read from the running
// copy of the site too.

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { collectPages } from './collectPages.mjs';
import { buildIndex, pageText, searchIndex } from './siteIndex.mjs';

const ORIGIN = 'https://shop.example';
const LOCAL = 'http://localhost:3000';
const PAGES = {
  '/product': '<main><h1>Our shop</h1><p>Pick a product.</p></main>',
  '/product?id=1': '<main><h1>Two person tent</h1><p>It weighs 2 kg.</p></main>',
  '/product?id=2&lang=en': '<main><h1>Head torch</h1><p>It runs for 40 hours.</p></main>',
  '/delivery': '<main><h1>Delivery</h1><p>It takes two days.</p></main>',
  '/index.php?q=%D7%97%D7%A9%D7%91%D7%95%D7%9F': '<main><h1>חשבון</h1><p>Your orders.</p></main>',
  '/index.php?route=account': '<main><h1>Your account</h1><p>Sign in.</p></main>',
};
const siteFetch = globalThis.fetch;
let sitemapPaths = [];

beforeEach(() => {
  globalThis.fetch = async (url) => {
    const { origin, pathname, search } = new URL(url);
    if (pathname === '/sitemap.xml') {
      const entries = sitemapPaths.map((path) => `<url><loc>${ORIGIN}${path.replaceAll('&', '&amp;')}</loc></url>`);
      return new Response(`<urlset>${entries.join('')}</urlset>`);
    }
    assert.equal(origin, LOCAL, 'a page is read from the running copy of the site');
    const html = PAGES[pathname + search];
    return new Response(html ?? '', { status: html ? 200 : 404 });
  };
});

afterEach(() => {
  globalThis.fetch = siteFetch;
});

function collect(paths, exclude) {
  sitemapPaths = paths;
  return collectPages({ sitemapUrl: `${LOCAL}/sitemap.xml`, origin: LOCAL, exclude });
}

test('pages that differ by their query string alone are each read and found by their own address', async () => {
  const index = buildIndex(await collect(['/product?id=1', '/product?id=2&lang=en', '/delivery']));
  assert.deepEqual(index.passages.map(({ url, title }) => [url, title]), [
    ['/product?id=1', 'Two person tent'],
    ['/product?id=2&lang=en', 'Head torch'],
    ['/delivery', 'Delivery'],
  ]);
  const [found] = searchIndex(index, 'torch');
  assert.equal(found.url, '/product?id=2&lang=en');
  assert.match(pageText(index, found.url).text, /40 hours/);
});

test('an excluded path leaves out its pages whatever their query string', async () => {
  const pages = await collect(['/product?id=1', '/product?id=2&lang=en', '/delivery'], ['/product']);
  assert.deepEqual(pages.map(({ url }) => url), ['/delivery']);
});

test('an excluded path may name a query string, for a site that serves every page from one path', async () => {
  const pages = await collect(['/index.php?route=account', '/delivery'], ['/index.php?route=account']);
  assert.deepEqual(pages.map(({ url }) => url), ['/delivery']);
  const hebrew = await collect(['/index.php?q=%D7%97%D7%A9%D7%91%D7%95%D7%9F', '/delivery'], ['/index.php?q=חשבון']);
  assert.deepEqual(hebrew.map(({ url }) => url), ['/delivery']);
});

// Serves each address of `files` and answers 404 at any other. Returns the addresses read, in order.
function serve(files) {
  const read = [];
  globalThis.fetch = async (url) => {
    read.push(String(url));
    assert.ok(read.length < 50, 'the sitemaps are read without end');
    const body = files[String(url)];
    return new Response(body ?? 'Not found', { status: body === undefined ? 404 : 200 });
  };
  return read;
}

const indexOf = (...urls) => `<sitemapindex>${urls.map((url) => `<sitemap><loc>${url}</loc></sitemap>`).join('')}</sitemapindex>`;
const urlsetOf = (...urls) => `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`;

const COPY = {
  [`${LOCAL}/sitemap-0.xml`]: urlsetOf(`${ORIGIN}/delivery`),
  [`${LOCAL}/delivery`]: PAGES['/delivery'],
};

async function urlsFrom(files) {
  const read = serve({ ...COPY, ...files });
  const pages = await collectPages({ sitemapUrl: `${LOCAL}/sitemap.xml`, origin: LOCAL });
  return { read, urls: pages.map(({ url }) => url) };
}

test('the sitemaps of a sitemap index, as next-sitemap writes it, are read from the running copy', async () => {
  const { read, urls } = await urlsFrom({ [`${LOCAL}/sitemap.xml`]: indexOf(`${ORIGIN}/sitemap-0.xml`) });
  assert.deepEqual(urls, ['/delivery']);
  assert.deepEqual(read, [`${LOCAL}/sitemap.xml`, `${LOCAL}/sitemap-0.xml`, `${LOCAL}/delivery`]);
});

test('the /sitemap.xml of another host in an index does not read the index again', async () => {
  const docs = 'https://docs.shop.example';
  const { read, urls } = await urlsFrom({
    [`${LOCAL}/sitemap.xml`]: indexOf(`${ORIGIN}/sitemap-0.xml`, `${docs}/sitemap.xml`),
    [`${docs}/sitemap.xml`]: indexOf(`${docs}/sitemap-guides.xml`),
    [`${docs}/sitemap-guides.xml`]: urlsetOf(`${docs}/guide`),
  });
  assert.deepEqual(urls, ['/delivery']);
  assert.equal(read.filter((url) => url === `${LOCAL}/sitemap.xml`).length, 1);
});

test('a sitemap the running copy does not serve is read from the address the index gives', async () => {
  const people = `${ORIGIN}/people/sitemap.xml`;
  const files = {
    [`${LOCAL}/sitemap.xml`]: indexOf(`${ORIGIN}/sitemap-0.xml`, people),
    [people]: urlsetOf(`${ORIGIN}/product?id=1`),
    [`${LOCAL}/product?id=1`]: PAGES['/delivery'],
  };
  assert.deepEqual((await urlsFrom(files)).urls, ['/delivery', '/product?id=1']);
  await assert.rejects(urlsFrom({ ...files, [people]: undefined }), /The sitemap answered 404: https:\/\/shop\.example\/people/);
});

test('two hosts that each list a /sitemap-0.xml do not put a page in the index twice', async () => {
  const { urls } = await urlsFrom({
    [`${LOCAL}/sitemap.xml`]: indexOf(`${ORIGIN}/sitemap-0.xml`, 'https://docs.shop.example/sitemap-0.xml'),
  });
  assert.deepEqual(urls, ['/delivery']);
});
