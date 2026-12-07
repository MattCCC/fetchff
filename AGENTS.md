# Working on fetchff

fetchff is a TypeScript HTTP client built on native fetch. Keep the core free of
runtime dependencies and keep React integration in the `fetchff/react` entrypoint.

## Repository map

- `src/index.ts`: public core exports; `src/react/index.ts`: React hook.
- `src/types/`: public request, response, endpoint, cache, and hook contracts.
- `src/*-handler.ts`, `src/*-manager.ts`: request pipeline and shared state.
- `test/`: Jest tests; `test/types/`: compile-time usage checks.
- `README.md`: human documentation; `docs/examples/`: executable usage examples.
- `skills/fetchff/SKILL.md`: guidance for integrating the installed package.
- `scripts/generate-agent-docs.mjs`: generates the versioned agent references.

## Changes and validation

Install development dependencies with `npm ci`. Use the existing TypeScript,
ESLint, and Prettier conventions. Preserve unrelated work in the checkout.

For a completed change, run:

```sh
npm run type-check
npm run lint
npm test -- --ci --maxWorkers=2
npm run docs:check
npm run test:package
```

`docs:check` builds the package and checks generated documentation for drift.
`test:package` checks the npm tarball, its public entrypoints, documentation links,
and example types against the packaged declarations. Run `npm run size` for
runtime changes. The test suite requires 100% source coverage; keep that threshold.
Use mocked requests in tests, including documentation examples.

## Documentation and releases

Edit `README.md`, declaration comments in `src/`, the integration skill, and
examples as the authoritative sources. Run `npm run docs:generate` after changing
them or the package version; commit the generated `llms*.txt`, `docs/llms*.txt`,
and `docs/api-reference.json` with the change. Do not edit generated files by hand.

Document public exports and real options rather than internal helpers. Cache and
stale durations use seconds; timeouts, retries, deduplication, and polling use
milliseconds. Keep direct requests and React defaults distinct. Public behavior
changes need corresponding usage examples or tests.

`npm pack` and `npm publish` run `prepack` to rebuild, regenerate, and validate the
agent assets. The `version` hook regenerates and stages the five generated files
for npm's version commit. This does not authorize publishing a release or pushing tags.
