import assert from 'node:assert/strict';
import test from 'node:test';
import { corsHeaders, prepareMcp } from './cors.mjs';

const SITE = 'https://mysite.example';

function responseOf() {
  return {
    status: 0,
    headers: {},
    ended: false,
    writeHead(status, headers = {}) {
      this.status = status;
      Object.assign(this.headers, headers);
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end() {
      this.ended = true;
    },
  };
}

test('a preflight from an allowed site is 204 and names that site, not every site', () => {
  const response = responseOf();
  const done = prepareMcp({ method: 'OPTIONS', headers: { origin: SITE } }, response, SITE);
  assert.equal(done, true);
  assert.equal(response.status, 204);
  assert.equal(response.ended, true);
  assert.equal(response.headers['Access-Control-Allow-Origin'], SITE);
  assert.equal(response.headers['Access-Control-Allow-Methods'], 'POST');
  assert.match(response.headers['Access-Control-Allow-Headers'], /mcp-protocol-version/);
  assert.equal(response.headers['Access-Control-Expose-Headers'], 'mcp-session-id');
  assert.equal(response.headers.Vary, 'Origin');
});

test('a preflight from any other site gets no allow-origin header', () => {
  const response = responseOf();
  prepareMcp({ method: 'OPTIONS', headers: { origin: 'https://other.example' } }, response, SITE);
  assert.equal(response.status, 204);
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined);
});

test('a comma-separated allow list admits each named site', () => {
  const headers = corsHeaders(SITE, 'https://shop.example, https://mysite.example');
  assert.equal(headers['Access-Control-Allow-Origin'], SITE);
  const refused = corsHeaders('https://nope.example', 'https://shop.example, https://mysite.example');
  assert.equal(refused['Access-Control-Allow-Origin'], undefined);
});

test('a star echoes the calling origin, since this server sets no cookie', () => {
  assert.equal(corsHeaders(SITE, '*')['Access-Control-Allow-Origin'], SITE);
});

test('with no allow list a preflight carries no CORS headers, and a POST is left for the MCP transport', () => {
  const preflight = responseOf();
  prepareMcp({ method: 'OPTIONS', headers: { origin: SITE } }, preflight, '');
  assert.equal(preflight.status, 204);
  assert.deepEqual(preflight.headers, {});

  const post = responseOf();
  const done = prepareMcp({ method: 'POST', headers: { origin: SITE } }, post, SITE);
  assert.equal(done, false);
  assert.equal(post.ended, false);
  assert.equal(post.headers['Access-Control-Allow-Origin'], SITE);
});

test('a method other than POST or OPTIONS is refused, and still names an allowed site', () => {
  const response = responseOf();
  prepareMcp({ method: 'GET', headers: { origin: SITE } }, response, SITE);
  assert.equal(response.status, 405);
  assert.equal(response.headers.Allow, 'POST, OPTIONS');
  assert.equal(response.headers['Access-Control-Allow-Origin'], SITE);
});
