import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserCommand } from './openBrowser.ts';

const SIGN_IN = 'https://gateway.test/signin?response_type=code&client_id=aiconnect-cli'
  + '&redirect_uri=http%3A%2F%2F127.0.0.1%3A5555%2Fcallback';

test('on Windows, explorer gets the address in double quotes, since it opens the Documents folder without them', () => {
  const command = browserCommand(SIGN_IN, 'win32');
  assert.deepEqual([command?.file, command?.args], ['explorer', [`"${SIGN_IN}"`]]);
  assert.equal(command?.options.windowsVerbatimArguments, true, 'Node would escape the quotes');
});

test('macOS and Linux get the address as it is, and a system without an opener gets no command', () => {
  assert.deepEqual(browserCommand(SIGN_IN, 'darwin')?.args, [SIGN_IN]);
  assert.deepEqual([browserCommand(SIGN_IN, 'linux')?.file, browserCommand(SIGN_IN, 'linux')?.args],
    ['xdg-open', [SIGN_IN]]);
  assert.equal(browserCommand(SIGN_IN, 'freebsd'), null);
});
