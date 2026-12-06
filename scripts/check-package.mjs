import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temp = await mkdtemp(join(tmpdir(), 'fetchff-package-'));
const originalFetch = globalThis.fetch;
try {
  // Skip lifecycle scripts here: CI/prepublish already build and check docs.
  // Using a real tarball verifies both the files allowlist and npm ignore rules.
  const [pack] = JSON.parse(
    execFileSync(
      'npm',
      [
        'pack',
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        temp,
        '--cache',
        join(temp, 'npm-cache'),
      ],
      { cwd: root, encoding: 'utf8' },
    ),
  );
  const files = new Set(pack.files.map((file) => file.path));
  for (const required of [
    'llms.txt',
    'llms-full.txt',
    'docs/llms.txt',
    'docs/llms-full.txt',
    'docs/api-reference.json',
    'skills/fetchff/SKILL.md',
    'AGENTS.md',
    'CONTRIBUTING.md',
    'dist/index.d.ts',
    'dist/react/index.d.ts',
  ])
    assert(files.has(required), `Missing npm package file: ${required}`);
  assert(
    ![...files].some((file) => /^(src|test|scripts|node_modules)\//.test(file)),
    'Development files leaked into the package',
  );
  assert(
    ![...files].some((file) => file.endsWith('.map')),
    'Source maps must stay out of the npm package',
  );
  assert(
    !files.has('dist/react/index.d.mts'),
    'Only the React declaration file used by package exports should ship',
  );
  assert(
    pack.size <= 225_000,
    `Compressed npm package exceeds 225 kB: ${pack.size} bytes`,
  );
  assert(
    pack.unpackedSize <= 900_000,
    `Unpacked npm package exceeds 900 kB: ${pack.unpackedSize} bytes`,
  );
  const exampleNames = (await readdir(join(root, 'docs/examples'))).filter(
    (name) => name.endsWith('.ts'),
  );
  for (const name of exampleNames)
    assert(files.has(`docs/examples/${name}`), `Missing example: ${name}`);

  await writeFile(join(temp, 'package.json'), '{"private":true}\n');
  execFileSync(
    'npm',
    [
      'install',
      join(temp, pack.filename),
      '--prefix',
      temp,
      '--ignore-scripts',
      '--omit=dev',
      '--offline',
      '--no-audit',
      '--no-fund',
      '--cache',
      join(temp, 'npm-cache'),
    ],
    { cwd: temp, stdio: 'pipe' },
  );
  assert.deepEqual(
    (await readdir(join(temp, 'node_modules'))).filter(
      (name) => !name.startsWith('.'),
    ),
    ['fetchff'],
    'Installing fetchff must not install additional packages',
  );
  const installed = join(temp, 'node_modules/fetchff');
  const resolvedInstalled = await realpath(installed);
  // React remains optional for core consumers; this fixture supplies the app's React.
  await symlink(
    join(root, 'node_modules/react'),
    join(temp, 'node_modules/react'),
    'dir',
  );
  const read = (file) => readFile(join(installed, file), 'utf8');
  const pkg = JSON.parse(await read('package.json'));
  const api = JSON.parse(await read('docs/api-reference.json'));
  assert.equal(api.version, pkg.version);
  assert.equal(api.package, pkg.name);
  assert.equal(
    Object.keys(pkg.dependencies || {}).length,
    0,
    'Core must have no runtime dependencies',
  );
  assert.equal(
    Object.keys(pkg.optionalDependencies || {}).length,
    0,
    'Build tools must not become optional consumer dependencies',
  );
  assert(
    (await read('llms-full.txt')).length < 1000,
    'The root full-reference file should remain a small pointer',
  );

  // Check offline navigation from both discovery locations and from the skill.
  for (const file of [
    'llms.txt',
    'llms-full.txt',
    'docs/llms.txt',
    'skills/fetchff/SKILL.md',
  ]) {
    const text = await read(file);
    for (const [, target] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      assert(
        !/^[a-z]+:/i.test(target),
        `Expected a local reference in ${file}: ${target}`,
      );
      await readFile(resolve(installed, dirname(file), target.split('#')[0]));
    }
  }

  // Resolve public entrypoints exactly as an installed consumer would.
  const require = createRequire(join(temp, 'consumer.cjs'));
  const core = require('fetchff');
  const react = require('fetchff/react');
  assert.equal(typeof react.useFetcher, 'function');
  assert.equal(core.fetchf, core.fetchff);
  for (const entry of [
    'fetchff/llms.txt',
    'fetchff/docs/api-reference.json',
    'fetchff/skills/fetchff/SKILL.md',
  ]) {
    assert(require.resolve(entry).startsWith(resolvedInstalled));
  }
  for (const [name, runtime] of [
    ['fetchff', core],
    ['fetchff/react', react],
  ]) {
    assert.deepEqual(
      api.modules[name].exports
        .filter((item) => item.kind === 'value')
        .map((item) => item.name)
        .sort(),
      Object.keys(runtime).sort(),
      `API inventory differs from ${name} runtime exports`,
    );
  }
  for (const name of [
    'RequestConfig',
    'RetryConfig',
    'CacheOptions',
    'ApiHandlerConfig',
  ]) {
    assert(api.configuration[name].length > 0, `Missing expanded ${name}`);
    assert(!api.configuration[name].some((item) => item.name.startsWith('_')));
  }
  assert(
    api.configuration.RequestConfig.some((item) => item.name === 'credentials'),
    'Missing inherited native fetch options',
  );
  assert(
    api.configuration.RequestConfig.some((item) => item.name === 'cacheTime'),
    'Missing inherited cache options',
  );

  // Compile every shipped example against the installed declarations, without
  // the repository's tsconfig paths mapping imports back to src/.
  const consumerProgram = ts.createProgram(
    exampleNames.map((name) => join(installed, 'docs/examples', name)),
    {
      strict: true,
      noEmitOnError: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.Node16,
      moduleResolution: ts.ModuleResolutionKind.Node16,
      outDir: join(temp, 'examples'),
      types: [],
      skipLibCheck: false,
    },
  );
  const diagnostics = ts.getPreEmitDiagnostics(consumerProgram);
  if (diagnostics.length) {
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => temp,
        getCanonicalFileName: (file) => file,
        getNewLine: () => '\n',
      }),
    );
  }
  assert(!consumerProgram.emit().emitSkipped);

  const requests = [];
  globalThis.fetch = async (url, config) => {
    requests.push({ url, config });
    return new Response(JSON.stringify({ id: 1, name: 'Ada' }), {
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const recipes = require(join(temp, 'examples/example-agent-recipes.js'));
  assert.equal(requests.length, 0, 'Importing examples must not send requests');
  assert.equal(
    (await recipes.getUser('https://example.test', 1, 'test')).data.name,
    'Ada',
  );
  assert.equal(requests[0].url, 'https://example.test/users/1?details=true');
  const repository = recipes.createUsersApi('https://example.test');
  await repository.createUser({ body: { name: 'Ada' } });
  assert.equal(requests[1].config.body, JSON.stringify({ name: 'Ada' }));

  // Smoke-test the browser ESM bundle as well as the Node CommonJS entrypoint.
  const browser = await import(pathToFileURL(join(installed, pkg.module)).href);
  assert.equal(
    (await browser.fetchf('https://example.test/esm')).data.name,
    'Ada',
  );
  console.log(
    `Verified ${pkg.name}@${pkg.version}: ${files.size} packaged files, ${pack.size} bytes compressed / ${pack.unpackedSize} bytes unpacked, offline documentation links, public exports, and ${exampleNames.length} compiled examples.`,
  );
} finally {
  globalThis.fetch = originalFetch;
  await rm(temp, { recursive: true, force: true });
}
