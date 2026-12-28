import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const program = fileURLToPath(new URL('./main.ts', import.meta.url));

function run(args: string[]): Promise<{ code: number | null; signal: NodeJS.Signals | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [program, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    // A missing value used to start the ten-minute sign-in. Stop the child if it does not exit on its own.
    const killer = setTimeout(() => child.kill(), 3_000);
    child.on('close', (code, signal) => {
      clearTimeout(killer);
      resolve({ code, signal, stderr });
    });
  });
}

test('a flag in place of --gateway is a missing value', async () => {
  const result = await run(['site-key', 'shop.example', '--gateway', '--no-browser']);
  assert.equal(result.stderr, 'missing value for --gateway\n');
  assert.equal(result.signal, null);
  assert.equal(result.code, 1);
});

test('a trailing --gateway is a missing value', async () => {
  const result = await run(['site-key', 'shop.example', '--gateway']);
  assert.equal(result.stderr, 'missing value for --gateway\n');
  assert.equal(result.signal, null);
  assert.equal(result.code, 1);
});
