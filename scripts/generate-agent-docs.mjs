import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFile(resolve(root, path), 'utf8');
const pkg = JSON.parse(await read('package.json'));
const check = process.argv.includes('--check');
const entrypoints = {
  fetchff: pkg.exports['.'].types,
  'fetchff/react': pkg.exports['./react'].types,
};
const program = ts.createProgram(
  Object.values(entrypoints).map((p) => resolve(root, p)),
  {
    strict: true,
    skipLibCheck: true,
    types: [],
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
  },
);
const checker = program.getTypeChecker();
const printer = ts.createPrinter({ removeComments: true });
const sortByName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const documentation = (symbol) => {
  const tags = symbol.getJsDocTags(checker);
  return {
    description: ts.displayPartsToString(
      symbol.getDocumentationComment(checker),
    ),
    ...Object.fromEntries(
      ['default', 'deprecated'].flatMap((name) => {
        const tag = tags.find((tag) => tag.name === name);
        return tag ? [[name, ts.displayPartsToString(tag.text) || true]] : [];
      }),
    ),
  };
};

const modules = {};
const configuration = {};
const configNames = new Set([
  'RequestConfig',
  'RetryConfig',
  'CacheOptions',
  'ApiHandlerConfig',
  'MutationSettings',
  'FetchResponse',
  'UseFetcherResult',
  'CacheStore',
]);

for (const [name, path] of Object.entries(entrypoints)) {
  const source = program.getSourceFile(resolve(root, path));
  if (!source) throw new Error(`Missing ${path}; run npm run build first.`);
  const exports = checker.getExportsOfModule(
    checker.getSymbolAtLocation(source),
  );
  modules[name] = {
    declarations: path.replace(/^\.\//, ''),
    exports: exports
      .map((exported) => {
        const symbol =
          exported.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(exported)
            : exported;
        const declarations = symbol.getDeclarations() || [];
        if (configNames.has(exported.name) && !configuration[exported.name]) {
          const type = checker.getDeclaredTypeOfSymbol(symbol);
          configuration[exported.name] = checker
            .getPropertiesOfType(type)
            .filter((property) => !property.name.startsWith('_'))
            .map((property) => {
              const declaration =
                property.valueDeclaration || property.declarations?.[0];
              return {
                name: property.name,
                optional: Boolean(property.flags & ts.SymbolFlags.Optional),
                type: checker.typeToString(
                  checker.getTypeOfSymbolAtLocation(
                    property,
                    declaration || source,
                  ),
                  declaration,
                  ts.TypeFormatFlags.NoTruncation,
                ),
                ...documentation(property),
              };
            })
            .sort(sortByName);
        }
        return {
          name: exported.name,
          kind: symbol.flags & ts.SymbolFlags.Value ? 'value' : 'type',
          declaration: declarations
            .map((declaration) =>
              printer.printNode(
                ts.EmitHint.Unspecified,
                declaration,
                declaration.getSourceFile(),
              ),
            )
            .join('\n'),
          ...documentation(symbol),
        };
      })
      .sort(sortByName),
  };
}

const examples = (await readdir(resolve(root, 'docs/examples')))
  .filter((name) => name.endsWith('.ts'))
  .sort()
  .map((name) => `docs/examples/${name}`);
const sourcePaths = [
  'README.md',
  'skills/fetchff/SKILL.md',
  ...Object.values(entrypoints).map((path) => path.replace(/^\.\//, '')),
  ...examples,
];
const sources = Object.fromEntries(
  await Promise.all(sourcePaths.map(async (path) => [path, await read(path)])),
);
const manifest = {
  schemaVersion: 1,
  package: pkg.name,
  version: pkg.version,
  generatedBy: 'scripts/generate-agent-docs.mjs',
  sources: Object.fromEntries(
    Object.entries(sources).map(([path, text]) => [
      path,
      createHash('sha256').update(text).digest('hex'),
    ]),
  ),
  notes: [
    'TypeScript API inventory, not JSON Schema. Declaration bundles include supporting types.',
    'Defaults and deprecations come from JSDoc; defaults may depend on the environment or entrypoint.',
    'Configuration expands inherited properties, excluding internal underscore-prefixed fields.',
  ],
  modules,
  configuration,
};

function index(prefix) {
  return `# fetchff

> AI-agent-friendly HTTP client built on native fetch, with no core runtime dependencies. Typed requests, API repositories, retries, caching, interceptors, and optional React hooks.

Documentation for **fetchff ${pkg.version}**, generated from this package's README, declaration bundles, integration skill, and examples. Prefer these installed files over documentation for another version. Cache durations use seconds; timeouts, retry delays, deduplication, and polling use milliseconds. Read parsed responses from \`response.data\`.

## Start here

- [Integration skill](${prefix}skills/fetchff/SKILL.md): Choosing APIs, configuration rules, and common mistakes.
- [Complete reference](${prefix}docs/llms-full.txt): Flattened README, full TypeScript declarations, skill, and examples.
- [Machine-readable API](${prefix}docs/api-reference.json): Version, public exports, expanded configuration types, JSDoc defaults, and deprecations.
- [README](${prefix}README.md): Feature explanations and human documentation.

## Examples

${examples.map((path) => `- [${path.split('/').pop()}](${prefix}${path}): Type-checked and exercised by the documentation tests.`).join('\n')}

## Type declarations

- [Core declarations](${prefix}${modules.fetchff.declarations}): All public core types and signatures.
- [React declarations](${prefix}${modules['fetchff/react'].declarations}): The \`useFetcher\` hook.

## Contributing

- [Agent contributor instructions](${prefix}AGENTS.md): Source layout, validation, and generation workflow.
- [Contributing guide](${prefix}CONTRIBUTING.md): Development and contribution process.
`;
}

// Flatten presentation-only HTML outside fenced examples. Never strip TS generics or JSX.
function flattenMarkdown(markdown) {
  let fence = null;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1][0] === fence[0] && marker[1].length >= fence.length)
          fence = null;
        return line;
      }
      if (fence) return line;
      return line
        .replace(/<summary>.*?<\/summary>/g, '')
        .replace(/<\/?(?:details|div|p|span|h4|img|br|b|i|code)\b[^>]*>/g, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const full = `# fetchff ${pkg.version}: complete reference

Generated by scripts/generate-agent-docs.mjs. Do not edit directly.
Sources: README.md, packaged TypeScript declarations, skills/fetchff/SKILL.md, and docs/examples/*.ts.
This document belongs to fetchff ${pkg.version}. The declaration bundles define the exact available API; the JSON reference provides a searchable inventory.
The README is flattened for reading. Relative links inside source sections retain their original source-file context; use llms.txt for navigable package links.

## Integration skill

${sources['skills/fetchff/SKILL.md'].replace(/^---\n[\s\S]*?\n---\n/, '').trim()}

## Human documentation (README.md)

${flattenMarkdown(sources['README.md'])}

## Complete TypeScript declarations

${Object.entries(entrypoints)
  .map(
    ([name, path]) =>
      `### ${name}\n\nSource: ${path}\n\n\`\`\`typescript\n${sources[path.replace(/^\.\//, '')].trim()}\n\`\`\``,
  )
  .join('\n\n')}

## Tested usage examples

${examples.map((path) => `### ${path}\n\n\`\`\`typescript\n${sources[path].trim()}\n\`\`\``).join('\n\n')}
`;
const outputs = {
  'llms.txt': index(''),
  'llms-full.txt': `# fetchff ${pkg.version}: complete reference\n\nRead [docs/llms-full.txt](docs/llms-full.txt) for the complete, flattened reference shipped with this version.\n\nThis pointer keeps the full reference in one place to reduce npm package size.\n`,
  'docs/llms.txt': index('../'),
  'docs/llms-full.txt': full.replace(/[\t ]+$/gm, ''),
  'docs/api-reference.json': `${JSON.stringify(manifest, null, 2)}\n`,
};
const stale = [];
for (const [path, content] of Object.entries(outputs)) {
  if (check) {
    if ((await read(path).catch(() => null)) !== content) stale.push(path);
  } else {
    await writeFile(resolve(root, path), content);
  }
}
if (stale.length) {
  throw new Error(
    `Stale agent documentation: ${stale.join(', ')}. Run npm run docs:generate and commit the results.`,
  );
}
console.log(
  `${check ? 'Verified' : 'Generated'} ${Object.keys(outputs).length} agent documentation files for ${pkg.name}@${pkg.version} in ${relative(process.cwd(), root) || '.'}.`,
);
