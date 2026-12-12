// What a browser on another origin needs before it can call this MCP server. The server sets no cookie,
// so an allow list of * echoes the calling origin instead of sending *, which a credentialed request refuses.

export const MCP_ALLOW_HEADERS = 'content-type, accept, mcp-protocol-version, mcp-session-id';
export const MCP_EXPOSE_HEADERS = 'mcp-session-id';

// `allowed` is ALLOWED_ORIGIN: one origin, a comma-separated list, or * for whichever origin called.
export function originAllowed(origin, allowed) {
  if (!origin || !allowed) {
    return false;
  }
  const list = allowed.split(',').map((item) => item.trim()).filter(Boolean);
  return list.includes('*') || list.includes(origin);
}

export function corsHeaders(origin, allowed) {
  if (!originAllowed(origin, allowed)) {
    return {};
  }
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': MCP_ALLOW_HEADERS,
    'Access-Control-Expose-Headers': MCP_EXPOSE_HEADERS,
  };
}

// Answers a preflight and a method this server does not take, and stamps a POST with the CORS headers
// before the MCP transport writes the body. Returns true when the response is already finished.
export function prepareMcp(request, response, allowed) {
  const origin = request.headers.origin;
  const headers = corsHeaders(typeof origin === 'string' ? origin : undefined, allowed);
  if (request.method === 'OPTIONS') {
    response.writeHead(204, headers).end();
    return true;
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST, OPTIONS', ...headers }).end();
    return true;
  }
  for (const [name, value] of Object.entries(headers)) {
    response.setHeader(name, value);
  }
  return false;
}
