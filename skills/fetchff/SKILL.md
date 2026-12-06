---
name: fetchff
description: Integrate or update fetchff HTTP requests, typed API repositories, caching, retries, interceptors, and fetchff/react hooks. Use when a project uses fetchff or the user requests it.
---

# Integrate fetchff

Read the installed package's `package.json` version and [documentation index](../../docs/llms.txt).
Use references shipped with that version rather than assuming the latest online API.
Paths here are relative to this skill inside the repository or npm package. If the
skill was copied elsewhere, resolve them from the project's installed `fetchff` directory.

For exact option names, types, defaults documented in JSDoc, and deprecated aliases,
consult [api-reference.json](../../docs/api-reference.json). Its `modules` list the
public exports; `configuration` expands the request, retry, cache, and API settings.
It is a TypeScript API inventory, not a JSON Schema validator for callback functions.
For feature explanations, search [llms-full.txt](../../docs/llms-full.txt), which
includes the README, complete declaration bundles, and executable examples.

## Choose the entrypoint

- Use `fetchf` (alias `fetchff`) from `fetchff` for direct requests. The first
  generic is the response data type: `fetchf<User>(url, config)`. Read parsed
  data from `response.data`; it is not an unread native Response.
- Use `createApiFetcher<Endpoints>` for a repository of named endpoints. Define
  endpoint types with `Endpoint<{ response, body, params, urlPathParams }>` or
  `OpenApiEndpoint<paths, '/users/{id}', 'get'>` for an existing generated schema.
  Supply `baseURL` or `apiUrl`, and an `endpoints` map containing URLs.
- Use `useFetcher<User>` from `fetchff/react` inside React components or hooks.
  Pass `null` to skip fetching, or `immediate: false` for manual `refetch()`.
  Handle `data`, `error`, `isLoading`, and `isFirstFetch` as needed. React has its
  own caching and deduplication defaults; do not assume direct-request defaults.

## Configure the existing behavior

- Put query values in `params`, route placeholders in `urlPathParams`, and JSON
  payloads in `body`. Objects are serialized automatically. Native fetch options
  are supported; `cache` is the native fetch cache mode, not a fetchff cache object.
- Configure retries with `retry: { retries, delay, backoff, maxDelay }`. Built-in
  retry rules restrict methods; decide whether replay is appropriate before
  opting a mutation into retries. Check `retry.shouldRetry` for custom rules.
- Set `cacheTime` and `staleTime` in **seconds**. `timeout`, `loadingTimeout`,
  `dedupeTime`, retry delays, and polling intervals are **milliseconds**.
  A custom `cacheKey` must distinguish the resources and identities it represents.
- Direct requests default to `strategy: 'reject'`. `softFail` resolves a response
  whose `error` must be checked. `defaultResponse` uses the configured fallback
  while retaining the error. `silent` leaves a failed request pending indefinitely;
  use it only when that behavior is intended.
- Use `onRequest`, `onResponse`, `onError`, and `onRetry` callbacks for interceptors.
  `onResponse` receives the parsed fetchff response. `parser` receives the native
  Response and takes precedence over `responseType`.
- Pass an `AbortSignal` through `signal`. Use `rejectCancelled: true` when ordinary
  cancellation should reject. Use `mutate(data, { refetch: true })` to update a
  response's cache and request fresh data.
- Prefer request or repository configuration for local behavior. `setDefaultConfig`
  changes shared defaults, so use it when the application intends that scope.

Adapt the [tested request recipes](../../docs/examples/example-agent-recipes.ts)
and [React example](../../docs/examples/example-react.ts) to the application.
Check resulting code with the application's TypeScript and test commands.
Avoid importing internal `src/` modules or inventing options from Axios, SWR,
or TanStack Query; use the installed declarations to resolve uncertainty.
