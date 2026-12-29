// The MCP client of the site's tools, loaded on the first question or to resume a waiting task (mcpTools.ts): a page
// whose visitor does neither never downloads the MCP client and its schema library. The Web Components build puts its
// own copy of the client, a script beside its own, in this module's place.

export async function loadMcp(): Promise<typeof import('@tensorpass/aiconnect/mcp')> {
  return import('@tensorpass/aiconnect/mcp');
}
