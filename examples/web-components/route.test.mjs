// The routes of the example's server: /api/mcp reaches the MCP server, any other readable path the page, and a
// target the URL parser cannot read, such as //, gets null so the server answers 400 and keeps serving.

import assert from 'node:assert/strict';
import test from 'node:test';
import { routeOf } from './route.mjs';

test('/api/mcp reaches the MCP server, with or without a query', () => {
  assert.equal(routeOf('/api/mcp'), 'mcp');
  assert.equal(routeOf('/api/mcp?probe=1'), 'mcp');
});

test('any other readable path, or no target, reaches the page', () => {
  for (const target of ['/', '/index.html', '/a//b', undefined]) {
    assert.equal(routeOf(target), 'page', String(target));
  }
});

test('a target the URL parser cannot read gets null instead of a throw', () => {
  for (const target of ['//', '///']) {
    assert.equal(routeOf(target), null, target);
  }
});
