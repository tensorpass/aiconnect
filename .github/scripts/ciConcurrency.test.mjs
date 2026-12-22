// The concurrency group of ci.yml. GitHub keeps one waiting run per group and cancels the others, so two commits of
// main in one group can leave the older one without CI.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = readFileSync(new URL('../workflows/ci.yml', import.meta.url), 'utf8');
const [, prefix, expression] = /^ {2}group: (.*)\$\{\{ (.*) \}\}$/m.exec(workflow);

// The expression uses only ==, && and ||, which give the same result in JavaScript as in GitHub Actions.
function groupOf(github) {
  return prefix + runInNewContext(expression, { github });
}

test('each commit pushed to main has a CI group of its own', () => {
  const push = { event_name: 'push', ref: 'refs/heads/main' };
  assert.notEqual(groupOf({ ...push, sha: 'a1' }), groupOf({ ...push, sha: 'b2' }));
});

test('the commits of one pull request share a CI group, and two pull requests do not', () => {
  const pull = { event_name: 'pull_request', ref: 'refs/pull/1/merge' };
  assert.equal(groupOf({ ...pull, sha: 'a1' }), groupOf({ ...pull, sha: 'b2' }));
  assert.notEqual(groupOf({ ...pull, sha: 'a1' }), groupOf({ ...pull, ref: 'refs/pull/2/merge', sha: 'a1' }));
});
