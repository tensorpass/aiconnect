// Opens an address in the developer's browser with the opener of their system. A system without one, such as a
// server, opens nothing: the command prints the address too.

import { spawn } from 'node:child_process';
import type { SpawnOptions } from 'node:child_process';

const OPENERS: Partial<Record<NodeJS.Platform, string>> = { darwin: 'open', win32: 'explorer', linux: 'xdg-open' };

export interface BrowserCommand {
  file: string;
  args: string[];
  options: SpawnOptions;
}

// The command that opens `url` on `platform`, or null for a system without an opener. Windows' explorer reads its
// command line itself: it takes an address that holds a `=`, as every sign in's query does, only inside double quotes,
// and opens the Documents folder without them. Node quotes an argument only for a space, a tab or a quote, so the
// quotes are written here and the argument is passed as it is. A serialised URL holds no double quote of its own.
export function browserCommand(url: string, platform: NodeJS.Platform): BrowserCommand | null {
  const file = OPENERS[platform];
  if (!file) {
    return null;
  }
  const options: SpawnOptions = { stdio: 'ignore', detached: true };
  return platform === 'win32'
    ? { file, args: [`"${url}"`], options: { ...options, windowsVerbatimArguments: true } }
    : { file, args: [url], options };
}

export function openBrowser(url: string): void {
  const command = browserCommand(url, process.platform);
  if (command) {
    spawn(command.file, command.args, command.options).on('error', () => undefined).unref();
  }
}
