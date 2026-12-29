// Runs npm from the release scripts with no shell, on Linux, macOS and Windows alike.
// On Windows npm is npm.cmd, and since the fix for CVE-2024-27980 Node starts a .cmd file only through a shell.
// The running Node starts npm's own JavaScript entry point instead, whose path npm passes to every script it runs
// as npm_execpath.
import { execFileSync, spawnSync } from 'node:child_process';

function npmEntryPoint() {
  const entryPoint = process.env.npm_execpath;
  if (!entryPoint) {
    throw new Error('npm_execpath is unset, so npm cannot be found: run this script through npm, '
      + 'for example npm run release:check');
  }
  return entryPoint;
}

// Runs npm and returns its output, throwing when it exits with an error, as execFileSync does.
export function runNpm(args, options = {}) {
  return execFileSync(process.execPath, [npmEntryPoint(), ...args], options);
}

// Runs npm and returns its exit status and output, for a check that expects a command to fail.
export function spawnNpm(args, options = {}) {
  return spawnSync(process.execPath, [npmEntryPoint(), ...args], options);
}

// Reads what npm pack --json prints: a list of the packed packages up to npm 11, and from npm 12 an object
// that holds them under their names.
export function packedPackages(output) {
  const packed = JSON.parse(output);
  return Array.isArray(packed) ? packed : Object.values(packed);
}
