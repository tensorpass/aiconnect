// Exercise the command used by publish.yml without fetching the live changelog.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./release-notes.mjs', import.meta.url));
const heading = '## 1.2.3, 18 December 2026 [#v123]\n';
const previous = '## 1.2.2, 17 December 2026\nPrevious notes.';

function run(markdown: string) {
  const source = 'data:text/markdown,' + encodeURIComponent(markdown);
  return spawnSync(process.execPath, [script, '1.2.3', source], { encoding: 'utf8' });
}

for (const [name, markdown] of [
  ['empty', heading + previous],
  ['whitespace-only', heading + ' \t\n\n'],
]) {
  test(`release notes reject ${name} sections`, () => {
    const result = run(markdown);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /no release notes for 1\.2\.3/);
    assert.equal(result.stdout, '');
  });
}

test('release notes include only the requested section and its changelog link', () => {
  const result = run(heading + '\nFixed a bug.\n\n' + previous);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'Fixed a bug.\n\nThe full changelog: https://tensorpass.app/docs/changelog#v123\n');
});
