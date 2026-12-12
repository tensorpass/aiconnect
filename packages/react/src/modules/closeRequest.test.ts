import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchCloseRequest } from './closeRequest.ts';
import type { CloseRequestWatcher } from './closeRequest.ts';

// A browser's CloseWatcher, played: it keeps the watchers made, and `back` sends the close request to the
// one made last, which the browser then destroys.
function browser() {
  const watchers: PlayedWatcher[] = [];
  class PlayedWatcher implements CloseRequestWatcher {
    onclose: (() => void) | null = null;
    destroyed = false;

    constructor() {
      watchers.push(this);
    }

    destroy() {
      this.destroyed = true;
    }
  }
  const back = () => {
    const watcher = watchers.findLast((made) => !made.destroyed);
    watcher?.onclose?.();
    watcher?.destroy();
  };
  return { Maker: PlayedWatcher, watchers, back };
}

test('a close request closes the layer once', () => {
  const { Maker, back } = browser();
  let closed = 0;
  watchCloseRequest(Maker, () => {
    closed += 1;
  });
  back();
  back();
  assert.equal(closed, 1);
});

test('the request goes to the layer opened last, and the layer under it closes on the next one', () => {
  const { Maker, back } = browser();
  const closed: string[] = [];
  watchCloseRequest(Maker, () => closed.push('module'));
  watchCloseRequest(Maker, () => closed.push('lightbox'));
  back();
  assert.deepEqual(closed, ['lightbox']);
  back();
  assert.deepEqual(closed, ['lightbox', 'module']);
});

test('the release takes the watcher away, so a later request closes nothing', () => {
  const { Maker, watchers, back } = browser();
  let closed = 0;
  const release = watchCloseRequest(Maker, () => {
    closed += 1;
  });
  release();
  assert.equal(watchers[0].destroyed, true);
  back();
  assert.equal(closed, 0);
});

test('a browser without CloseWatcher gets no watcher and a release that does nothing', () => {
  const release = watchCloseRequest(undefined, () => assert.fail('no request can come'));
  release();
});
