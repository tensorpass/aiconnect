// The address of a site's MCP server, resolved in one place for the source that connects to it (mcpToolSource.ts) and
// for the record of its tasks (mcpTasks/taskRecord.ts), whose keys name the server: both must read one address the
// same way, or a page would not find the task it recorded. This file imports nothing, so a page that only reads the
// record loads no MCP client.

// Resolves the address of an MCP server against the page.
// Input: `url`, the address as the site gave it, absolute or relative to the page, such as `/api/mcp`.
// Output: the absolute address. A server render has no page address, so a `url` that is relative, or that no URL can
// hold, is given back there as it is and fails at the first request: a component that makes its source as it renders
// does not fail the render. On a page it throws a TypeError for an address no URL can hold, and for a relative one when
// the page's own address is no base, such as `about:srcdoc`.
export function mcpServerAddress(url: string | URL): string | URL {
  const page = globalThis.location?.href;
  return page || URL.canParse(url) ? new URL(url, page) : url;
}
