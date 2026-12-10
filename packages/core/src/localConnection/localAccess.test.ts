// The browser's answer to its prompt to access apps on the device, read from a played Permissions API: the state
// each answer gives, its changes, and the browsers that do not know the permission's name.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalAccessWatch } from './localAccess.ts';
import type { PermissionQuery } from './localAccess.ts';

class PlayedStatus extends EventTarget {
  state: string;

  constructor(state: string) {
    super();
    this.state = state;
  }

  change(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('change'));
  }
}

// A Permissions API that knows `known` names and answers them with `status`, recording the names it is asked.
function played(status: PlayedStatus, known = ['loopback-network', 'local-network']) {
  const asked: string[] = [];
  const permissions: PermissionQuery = {
    query: async ({ name }) => {
      asked.push(name);
      if (!known.includes(name)) {
        throw new TypeError(`The provided value '${name}' is not a valid enum value of type PermissionName.`);
      }
      return status;
    },
  };
  return { permissions, asked };
}

test('the watch reads each answer of the browser\'s prompt from loopback-network alone', async () => {
  for (const state of ['denied', 'prompt', 'granted'] as const) {
    const { permissions, asked } = played(new PlayedStatus(state));
    const watch = new LocalAccessWatch(permissions);
    assert.equal(watch.state, 'unknown');
    assert.equal(await watch.read(), state);
    assert.equal(watch.state, state);
    assert.deepEqual(asked, ['loopback-network']);
  }
});

test('a visitor who allows the site again in the settings changes the state, and its listeners hear it', async () => {
  const status = new PlayedStatus('denied');
  const { permissions, asked } = played(status);
  const watch = new LocalAccessWatch(permissions);
  const heard: string[] = [];
  watch.subscribe(() => heard.push(watch.state));
  watch.subscribe(() => undefined);
  assert.equal(await watch.read(), 'denied');
  status.change('granted');
  assert.equal(watch.state, 'granted');
  status.change('granted');
  assert.deepEqual(heard, ['denied', 'granted']);
  assert.deepEqual(asked, ['loopback-network']);
});

test('a browser without the permission\'s name, or without the Permissions API, leaves the state unknown', async () => {
  const { permissions, asked } = played(new PlayedStatus('denied'), ['local-network-access']);
  assert.equal(await new LocalAccessWatch(permissions).read(), 'unknown');
  assert.deepEqual(asked, ['loopback-network']);
  assert.equal(await new LocalAccessWatch(undefined).read(), 'unknown');
  assert.equal(await new LocalAccessWatch(played(new PlayedStatus('mystery')).permissions).read(), 'unknown');
});
