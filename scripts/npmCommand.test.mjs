// The packed packages are read the same way from the list npm 11 prints and the object npm 12 prints.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packedPackages } from './npmCommand.mjs';

const design = { name: '@tensorpass/aiconnect-design', filename: 'tensorpass-aiconnect-design-0.1.30.tgz' };
const core = { name: '@tensorpass/aiconnect', filename: 'tensorpass-aiconnect-0.1.30.tgz' };

test('npm 11 prints the packed packages as a list', () => {
  assert.deepEqual(packedPackages(JSON.stringify([design, core])), [design, core]);
});

test('npm 12 prints the packed packages as an object keyed by package name', () => {
  assert.deepEqual(packedPackages(JSON.stringify({ [design.name]: design, [core.name]: core })), [design, core]);
});
