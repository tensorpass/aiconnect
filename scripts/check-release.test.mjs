// Unit tests for scripts/check-release.mjs: verifies that the release gate accepts a consistent workspace and rejects
// root, tag, Vue example, package metadata, packed tarball, MCP Registry and npm_execpath failures.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK_RELEASE = path.join(REPO_ROOT, 'scripts', 'check-release.mjs');
const REPOSITORY = 'git+https://github.com/tensorpass/aiconnect.git';
const VERSION = '0.1.27';

const FAKE_NPM = [
  "import { readFileSync } from 'node:fs';",
  "const index = process.argv.indexOf('--workspace');",
  'const workspace = index === -1 ? null : process.argv[index + 1];',
  "const table = JSON.parse(readFileSync(process.env.FAKE_PACK_TABLE, 'utf8'));",
  'const files = (table[workspace] ?? []).map((file) => ({ path: file }));',
  'process.stdout.write(JSON.stringify([{ files }]));',
].join('\n');

function baseManifest(folder, extra = {}) {
  const name = folder === 'core' ? '@tensorpass/aiconnect' : `@tensorpass/aiconnect-${folder}`;
  return {
    name,
    version: VERSION,
    license: 'Apache-2.0',
    publishConfig: { access: 'public' },
    repository: { type: 'git', url: REPOSITORY, directory: `packages/${folder}` },
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    ...extra,
  };
}

function defaultWorkspace() {
  const packages = {
    design: baseManifest('design'),
    core: baseManifest('core', {
      dependencies: { '@tensorpass/aiconnect-design': VERSION },
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
        './guards': { types: './dist/guards.d.ts', import: './dist/guards.js' },
      },
      bin: { aiconnect: './dist/cli.js' },
    }),
    react: baseManifest('react', {
      dependencies: { '@tensorpass/aiconnect': VERSION, '@tensorpass/aiconnect-design': VERSION },
      exports: { '.': './dist/index.js', './styles.css': './dist/styles.css' },
    }),
    elements: baseManifest('elements', {
      devDependencies: { '@tensorpass/aiconnect': VERSION },
      dependencies: { '@tensorpass/aiconnect-react': VERSION },
    }),
  };
  const packed = {
    '@tensorpass/aiconnect-design': ['LICENSE', 'NOTICE', 'README.md', 'dist/index.d.ts', 'dist/index.js'],
    '@tensorpass/aiconnect': [
      'LICENSE', 'NOTICE', 'README.md', 'dist/index.d.ts', 'dist/index.js',
      'dist/guards.d.ts', 'dist/guards.js', 'dist/cli.js',
    ],
    '@tensorpass/aiconnect-react': ['LICENSE', 'NOTICE', 'README.md', 'dist/index.js', 'dist/styles.css'],
    '@tensorpass/aiconnect-elements': ['LICENSE', 'NOTICE', 'README.md', 'dist/index.d.ts', 'dist/index.js'],
  };
  return {
    root: { name: 'aiconnect', version: VERSION, private: true },
    vue: { name: 'aiconnect-example-vue', dependencies: { '@tensorpass/aiconnect': VERSION } },
    packages,
    packed,
    registry: {
      'docs.server.json': { name: 'io.github.tensorpass/aiconnect-docs', version: VERSION },
      'account.server.json': { name: 'io.github.tensorpass/tensorpass-account', version: VERSION },
    },
  };
}

async function writeJson(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

async function createFixture(t, mutate = () => {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'aiconnect-check-release-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = defaultWorkspace();
  mutate(state);
  await writeJson(path.join(dir, 'package.json'), state.root);
  await writeJson(path.join(dir, 'examples', 'vue', 'package.json'), state.vue);
  for (const [folder, manifest] of Object.entries(state.packages)) {
    await writeJson(path.join(dir, 'packages', folder, 'package.json'), manifest);
  }
  await mkdir(path.join(dir, 'mcp-registry'), { recursive: true });
  for (const [file, record] of Object.entries(state.registry)) {
    await writeJson(path.join(dir, 'mcp-registry', file), record);
  }
  const fakeNpm = path.join(dir, 'fake-npm.mjs');
  const packTable = path.join(dir, 'packed.json');
  await writeFile(fakeNpm, FAKE_NPM);
  await writeJson(packTable, state.packed);
  return { dir, fakeNpm, packTable };
}

function runCheck(fixture, options = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(?:npm_execpath|github_ref)$/i.test(key)),
  );
  if (options.useFakeNpm !== false) {
    env.npm_execpath = fixture.fakeNpm;
    env.FAKE_PACK_TABLE = fixture.packTable;
  }
  if (options.githubRef !== undefined) {
    env.GITHUB_REF = options.githubRef;
  }
  return spawnSync(process.execPath, [CHECK_RELEASE], { cwd: fixture.dir, env, encoding: 'utf8' });
}

test('passes on a matching workspace, nested exports, bin entries and matching release tag', async (t) => {
  const fixture = await createFixture(t);
  const tagRun = runCheck(fixture, { githubRef: `refs/tags/v${VERSION}` });
  assert.equal(tagRun.status, 0, tagRun.stderr);
  assert.match(tagRun.stdout, /@tensorpass\/aiconnect@0\.1\.27: metadata and 8 packed files checked/);
  assert.match(tagRun.stdout, /io\.github\.tensorpass\/aiconnect-docs@0\.1\.27: registry record checked/);

  const branchRun = runCheck(fixture, { githubRef: 'refs/heads/main' });
  assert.equal(branchRun.status, 0, branchRun.stderr);
});

test('rejects a workspace root that is not private', async (t) => {
  const fixture = await createFixture(t, (state) => {
    state.root.private = false;
  });
  const result = runCheck(fixture);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /The workspace root must never be published/);
});

test('rejects a release tag whose version differs from the root version', async (t) => {
  const fixture = await createFixture(t);
  const result = runCheck(fixture, { githubRef: 'refs/tags/v0.1.28' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Release tag must match package versions/);
});

test('rejects a Vue example dependency whose version differs from the root', async (t) => {
  const fixture = await createFixture(t, (state) => {
    state.vue.dependencies['@tensorpass/aiconnect'] = '0.1.26';
  });
  const result = runCheck(fixture);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /examples\/vue: mismatched dependency @tensorpass\/aiconnect/);
});

test('rejects package version and internal dependency or devDependency drift', async (t) => {
  const versionDrift = await createFixture(t, (state) => {
    state.packages.react.version = '0.1.26';
  });
  const versionResult = runCheck(versionDrift);
  assert.notEqual(versionResult.status, 0);
  assert.match(versionResult.stderr, /@tensorpass\/aiconnect-react: version differs from root/);

  const depDrift = await createFixture(t, (state) => {
    state.packages.react.dependencies['@tensorpass/aiconnect'] = '0.1.26';
  });
  const depResult = runCheck(depDrift);
  assert.notEqual(depResult.status, 0);
  assert.match(depResult.stderr, /@tensorpass\/aiconnect-react: mismatched dependency @tensorpass\/aiconnect/);

  const devDepDrift = await createFixture(t, (state) => {
    state.packages.elements.devDependencies['@tensorpass/aiconnect'] = '0.1.26';
  });
  const devDepResult = runCheck(devDepDrift);
  assert.notEqual(devDepResult.status, 0);
  assert.match(devDepResult.stderr, /@tensorpass\/aiconnect-elements: mismatched dependency @tensorpass\/aiconnect/);
});

test('rejects invalid package publish metadata', async (t) => {
  const badLicense = await createFixture(t, (state) => {
    state.packages.design.license = 'MIT';
  });
  assert.notEqual(runCheck(badLicense).status, 0);

  const badAccess = await createFixture(t, (state) => {
    state.packages.design.publishConfig.access = 'restricted';
  });
  assert.notEqual(runCheck(badAccess).status, 0);

  const badDirectory = await createFixture(t, (state) => {
    state.packages.design.repository.directory = 'packages/wrong';
  });
  assert.notEqual(runCheck(badDirectory).status, 0);
});

test('rejects a tarball missing NOTICE, a nested export or a bin entry', async (t) => {
  const cases = [
    ['NOTICE', /@tensorpass\/aiconnect: missing NOTICE in tarball/],
    ['dist/guards.js', /@tensorpass\/aiconnect: missing \.\/dist\/guards\.js in tarball/],
    ['dist/cli.js', /@tensorpass\/aiconnect: missing \.\/dist\/cli\.js in tarball/],
  ];
  for (const [omitted, expected] of cases) {
    const fixture = await createFixture(t, (state) => {
      state.packed['@tensorpass/aiconnect'] = state.packed['@tensorpass/aiconnect'].filter((file) => file !== omitted);
    });
    const result = runCheck(fixture);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expected);
  }
});

test('rejects missing or stale MCP Registry server.json records', async (t) => {
  const emptyRegistry = await createFixture(t, (state) => {
    state.registry = {};
  });
  const emptyResult = runCheck(emptyRegistry);
  assert.notEqual(emptyResult.status, 0);
  assert.match(emptyResult.stderr, /mcp-registry: no server\.json record/);

  const staleRegistry = await createFixture(t, (state) => {
    state.registry['docs.server.json'].version = '0.1.26';
  });
  const staleResult = runCheck(staleRegistry);
  assert.notEqual(staleResult.status, 0);
  assert.match(staleResult.stderr, /mcp-registry\/docs\.server\.json: version differs from root/);
});

test('fails with a clear error when npm_execpath is unset', async (t) => {
  const fixture = await createFixture(t);
  const result = runCheck(fixture, { useFakeNpm: false });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /npm_execpath is unset/);
});
