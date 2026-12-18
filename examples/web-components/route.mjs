// Picks what the example's server answers for a request target: the MCP server at /api/mcp, the page for any
// other path, or null for a target the URL parser cannot read, such as //, which the server answers with a 400.

export function routeOf(target) {
  // URL.parse returns null where new URL throws. A throw in the request handler is outside the promise's catch,
  // so it would stop the server and every later request would be refused.
  const url = URL.parse(target ?? '/', 'http://localhost');
  if (url === null) {
    return null;
  }
  return url.pathname === '/api/mcp' ? 'mcp' : 'page';
}
