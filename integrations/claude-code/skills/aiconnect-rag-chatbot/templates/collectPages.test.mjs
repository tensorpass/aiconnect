import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { collectPages } from './collectPages.mjs';

const ORIGIN = 'https://shop.example';
const realFetch = globalThis.fetch;

// Serves `files` by path, counts each fetch, and refuses past a limit so a loop fails the test instead of hanging it.
function serve(files) {
  const fetched = [];
  globalThis.fetch = async (url) => {
    const { pathname } = new URL(url);
    fetched.push(pathname);
    if (fetched.length > 50) {
      throw new Error(`stopped after ${fetched.length} fetches of ${url}`);
    }
    const body = files[pathname];
    return body === undefined ? new Response('', { status: 404 }) : new Response(body);
  };
  return fetched;
}

const index = (...paths) => `<sitemapindex>${paths.map((path) => `<sitemap><loc>${ORIGIN}${path}</loc></sitemap>`).join('')}</sitemapindex>`;
const urlset = (...paths) => `<urlset>${paths.map((path) => `<url><loc>${ORIGIN}${path}</loc></url>`).join('')}</urlset>`;
const page = (title) => `<html><body><main><h1>${title}</h1><p>${title} text.</p></main></body></html>`;

afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a sitemap index that lists itself is read once', async () => {
  const fetched = serve({
    '/sitemap.xml': index('/sitemap.xml', '/pages.xml'),
    '/pages.xml': urlset('/about'),
    '/about': page('About'),
  });
  const pages = await collectPages({ sitemapUrl: `${ORIGIN}/sitemap.xml`, origin: ORIGIN });
  assert.deepEqual(pages.map((entry) => entry.url), ['/about']);
  assert.equal(fetched.filter((path) => path === '/sitemap.xml').length, 1);
});

test('two sitemap indexes that list each other end', async () => {
  const fetched = serve({
    '/sitemap.xml': index('/other.xml', '/pages.xml'),
    '/other.xml': index('/sitemap.xml'),
    '/pages.xml': urlset('/about'),
    '/about': page('About'),
  });
  const pages = await collectPages({ sitemapUrl: `${ORIGIN}/sitemap.xml`, origin: ORIGIN });
  assert.deepEqual(pages.map((entry) => entry.url), ['/about']);
  assert.deepEqual(fetched.filter((path) => path.endsWith('.xml')).sort(), ['/other.xml', '/pages.xml', '/sitemap.xml']);
});

test('sitemap indexes nested deeper than three levels stop with an error', async () => {
  serve({
    '/sitemap.xml': index('/a.xml'),
    '/a.xml': index('/b.xml'),
    '/b.xml': index('/c.xml'),
    '/c.xml': index('/d.xml'),
    '/d.xml': urlset('/about'),
  });
  await assert.rejects(
    collectPages({ sitemapUrl: `${ORIGIN}/sitemap.xml`, origin: ORIGIN }),
    /nest more than 3 deep: https:\/\/shop\.example\/d\.xml/,
  );
});

test('a sitemap index three levels deep is read in full', async () => {
  serve({
    '/sitemap.xml': index('/a.xml', '/news.xml'),
    '/a.xml': index('/b.xml'),
    '/b.xml': index('/c.xml'),
    '/c.xml': urlset('/about'),
    '/news.xml': urlset('/news/1'),
    '/about': page('About'),
    '/news/1': page('News'),
  });
  const pages = await collectPages({ sitemapUrl: `${ORIGIN}/sitemap.xml`, origin: ORIGIN });
  assert.deepEqual(pages.map((entry) => entry.url), ['/about', '/news/1']);
});
