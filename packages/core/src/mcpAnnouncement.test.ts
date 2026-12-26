import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  connectedMcpServers,
  mcpServerConnected,
} from './mcpAnnouncement.ts';

test('a page announces no more than two distinct MCP servers', () => {
  const page = 'https://shop.example.test/';

  mcpServerConnected('/mcp-one', page);
  mcpServerConnected('/mcp-two', page);
  mcpServerConnected('/mcp-three', page);

  assert.deepEqual([...connectedMcpServers()], [
    'https://shop.example.test/mcp-one',
    'https://shop.example.test/mcp-two',
  ]);
});