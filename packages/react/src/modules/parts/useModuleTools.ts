// The tools a module's conversation calls: the site's own source, or the site's MCP server, whose session the module
// changes as the visitor signs in or out.

import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ToolSource } from '@tensorpass/aiconnect';
import type { SiteVisitor } from '../../siteVisitor.ts';
import { mcpTools } from './mcpTools.ts';

export interface ModuleTools {
  tools?: ToolSource;
  mcp?: string;
  visitor?: SiteVisitor;
}

// The tools of the module: the site's own source, or the MCP server at `mcp`. The module's own client starts a new
// session once the site gives another `visitor`, since the server made the session it had for the earlier login. A site
// that gives its own source tells that source itself.
export function useModuleTools({ tools, mcp, visitor }: ModuleTools): ToolSource | undefined {
  const server = useMemo(() => (tools || !mcp ? undefined : mcpTools(mcp)), [tools, mcp]);
  const signedIn = useRef(visitor);
  useLayoutEffect(() => {
    if (signedIn.current !== visitor) {
      signedIn.current = visitor;
      server?.authorizationChanged();
    }
  }, [server, visitor]);
  return tools ?? server;
}
