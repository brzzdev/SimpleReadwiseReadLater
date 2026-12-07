# Effect in an MV3 extension

Research for [#5](https://github.com/brzzdev/SimpleReadwiseReadLater/issues/5), checked on 7 December 2026.

**Short answer:** Effect fits, with one condition: import it by module path (`effect/Effect`, `effect/Schema`), never from the `effect` barrel. With deep imports and `fetch` wrapped in `Effect.tryPromise`, a realistic Save slice is 86 kB minified (195 kB unminified). Barrel imports quadruple that under esbuild. The bundle has no `eval` or `new Function`, ran cleanly in a Chrome 159 MV3 service worker against the real Readwise endpoint, and passes `web-ext lint` with zero findings. Effect is still roughly 140 times the size of the same logic in plain TypeScript, so its cost is code size and a dependency, not compatibility.

## Versions checked

- `effect` **4.2.1** (npm `latest`, published 6 December 2026). v4.0.0 shipped on 1 October 2026 [Effect release 4.0.0]. v3 is on the `prev` tag at 3.22.6.
- `@effect/platform` **0.97.2** is the last v3-era release and peers on `effect ^3.22.2`. In v4 it no longer exists as an HTTP package: "Functionality from `@effect/platform` … now lives directly in `effect`", and `effect/unstable/http` became `effect/http` [Effect MIGRATION.md, "Package Consolidation" and "Unstable Module System"].
- `@effect/vitest` 4.2.1 (peer `vitest >=5.0.0 <6.0.0`), `vitest` 5.1.2, `esbuild` 0.28.2, `web-ext` 10.9.0, TypeScript 7.0.2 (the slices also typecheck under 5.9.3), headless Chromium 159.

## Sources

- **[Effect MIGRATION.md]**: <https://github.com/Effect-TS/effect/blob/main/MIGRATION.md>, v3 to v4 migration guide.
- **[Effect keep-alive]**: <https://github.com/Effect-TS/effect/blob/main/migration/fiber-keep-alive.md>.
- **[Effect release 4.0.0]**: <https://github.com/Effect-TS/effect/releases/tag/effect%404.0.0>; **[Effect release 4.2.1]**: <https://github.com/Effect-TS/effect/releases/tag/effect%404.2.1>.
- **[Effect bundle tooling]**: <https://github.com/Effect-TS/effect/blob/main/packages/tools/bundle/README.md> and its fixtures, for example <https://github.com/Effect-TS/effect/blob/main/packages/tools/bundle/fixtures/http-client.ts>.
- **[Effect testing docs]**: <https://github.com/Effect-TS/effect/blob/main/ai-docs/src/09_testing/10_effect-tests.ts> and <https://github.com/Effect-TS/effect/blob/main/ai-docs/src/09_testing/20_layer-tests.ts>.
- **[Effect source]**: the published `effect@4.2.1` package, read from `node_modules/effect/dist` (`Scheduler.js`, `Runtime.js`, `schema/SchemaJITCompiler.js`, `schema/SchemaJITCompiler/enable.js`, `http/FetchHttpClient.js`, and `package.json`).
- **[esbuild #1420]**: <https://github.com/evanw/esbuild/issues/1420>, "re-exported namespaces cannot be tree-shaked", open.
- **[esbuild API]**: <https://esbuild.github.io/api/>, "Minify" and "Ignore annotations".
- **[Chrome SW lifecycle]**: <https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle>.
- **[Chrome CSP]**: <https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy>.
- **[MDN CSP]**: <https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_Security_Policy>; **[MDN manifest CSP]**: <https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/content_security_policy>.
- **[MDN background]**: <https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts>.
- **[AMO source]**: <https://extensionworkshop.com/documentation/publish/source-code-submission/>; **[AMO policies]**: <https://extensionworkshop.com/documentation/publish/add-on-policies/>; **[AMO signing]**: <https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/>.
- **[Measured]**: the scripts in [Appendix: measurement](#appendix-measurement), run on 7 December 2026.

## Bundle size

Each slice reads a token through a `SettingsStore` service, decodes it with `Schema`, POSTs JSON to `https://readwise.io/api/v3/save/`, decodes the response with `Schema`, and maps every failure into a union of four `Data.TaggedError`s (`MissingToken`, `RateLimited`, `SaveFailed`, and `Unauthorised`). esbuild 0.28.2, `--bundle --format=esm --platform=browser --target=chrome120,firefox128`; gzip is `gzip -9`. Bytes [Measured]:

| Slice | Minified | Minified, gzip | Unminified | Unminified, gzip |
| --- | ---: | ---: | ---: | ---: |
| Plain TypeScript, no Effect | 625 | 430 | 894 | 504 |
| v4, deep imports, `Effect.tryPromise` + `fetch` | 85,916 | 29,417 | 195,465 | 43,916 |
| v4, deep imports, `FetchHttpClient` | 139,849 | 47,313 | 318,715 | 71,341 |
| v4, `from "effect"` barrel, `Effect.tryPromise` | 372,598 | 122,379 | 837,896 | 177,956 |
| v4, `from "effect"` barrel, `FetchHttpClient` | 419,626 | 138,406 | 947,409 | 202,315 |
| v3.22.6 + `@effect/platform` 0.97.2, deep imports, `FetchHttpClient` | 258,715 | 81,953 | 628,362 | 125,765 |

Smaller probes, minified (gzip): `Effect.runPromise(Effect.succeed(1))` is 29,383 (10,492) with `import * as Effect from "effect/Effect"` and 96,153 (33,649) with `import { Effect } from "effect"`. A `Schema.Struct` decode is 76,771 (26,180) deep and 366,500 (120,142) through the barrel [Measured].

What the numbers say:

- **Barrel imports are the trap.** The `effect` index is 149 lines of `export * as Name from "./Name.js"` [Effect source, `dist/index.js`]. esbuild cannot tree-shake a namespace reached through such a re-export, so the whole module object is kept [esbuild #1420]. For `Schema` that drags in JSON Schema generation, crypto, and networking modules that the slice never calls. Effect's own bundle fixtures import by path (`import * as Effect from "effect/Effect"`) and are measured with Rollup and terser, not esbuild [Effect bundle tooling]. Its docs and examples, however, import from the barrel [Effect testing docs], so copying them into an esbuild build quietly costs about 290 kB.
- **v4's "7.1 kB minimal program"** [Effect MIGRATION.md, "Performance and Bundle Size"] is a Rollup plus terser figure. esbuild's equivalent is 10.5 kB gzip.
- **`FetchHttpClient` costs about 54 kB minified** (18 kB gzip) over `Effect.tryPromise`, for request builders, `Headers`, `Cookies`, streaming bodies, and error types this extension doesn't need.
- **v4 roughly halves v3:** 140 kB against 259 kB for the same `FetchHttpClient` slice.
- **Gzip barely matters here.** An extension is read from local disk, so the raw size is what the browser parses. In the service worker probe below, the 142 kB minified probe bundle finished evaluating about 13 ms after the worker started, across three runs [Measured].

## Runtime compatibility: CSP, globals, and suspension

### CSP and `eval`

- Chrome MV3's `extension_pages` policy is `script-src 'self'; object-src 'self';` by default; the floor is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`, and `'unsafe-eval'` is rejected at install. It "applies to page and worker contexts in the extension", which includes the service worker [Chrome CSP].
- Firefox: "Manifest V3 does not allow `'unsafe-eval'` in `script-src`" [MDN manifest CSP]. The default MV3 policy is `script-src 'self'; upgrade-insecure-requests;`, under which `eval()` and `new Function()` are refused [MDN CSP].
- Effect 4 has exactly one code path that builds functions at runtime: Schema's JIT compiler, which calls `globalThis.Function(...)`. It is opt-in through the side-effect import `effect/schema/SchemaJITCompiler/enable`. Without that import, Schema uses its interpreter. Even with it, the compiler probes `Function("return true")` first and falls back to interpreted parsing "if dynamic function construction is blocked" [Effect source, `schema/SchemaJITCompiler/enable.js`]. The enable file is the only entry in `effect`'s `sideEffects` list, so nothing else can pull it in by accident [Effect source, `package.json`]. Don't import it: under extension CSP it would only add a blocked-eval console error. For build-time compilation, `effect/schema/SchemaAOTCompiler` generates static modules "for environments that disallow dynamic function construction", but YAGNI at this size.
- Grepping all unminified v4 bundles for `eval(`, `Function(`, and `globalThis.Function` finds nothing [Measured]. (v3's bundle has `eval(fiber)` methods on its internal op classes; they are method names, not calls to `eval`.)

### DOM and Node globals

- The only Node reference in any v4 deep-import bundle is `globalThis.process?.getBuiltinModule?.("node:async_hooks")?.AsyncResource`, optional-chained and inert in a browser. There is no `window`, `document`, `localStorage`, `XMLHttpRequest`, or `require` [Measured].
- Scheduling: Effect's scheduler uses `setImmediate` if present, then `scheduler.postTask`, then a `MessageChannel` when `"onmessage" in globalThis`, then `setTimeout` [Effect source, `Scheduler.js`]. A service worker and a Firefox event page both provide these. Timers use `setTimeout` [Effect source, `internal/effect.js`].
- **Runtime check:** the minified slice was loaded as a Chrome MV3 `service_worker` (`"type": "module"`) in headless Chromium 159 and called from the worker. Both HTTP variants returned `MissingToken` with empty `storage.sync` and `Unauthorised` with a bogus token against the real `https://readwise.io/api/v3/save/`, with no console errors [Measured]. The Firefox event page was not run. It is a page context, a superset of the worker's globals, under the same no-eval CSP, so no difference is expected, but this is inference rather than a run.

### Suspension between events

- Chrome terminates the worker after 30 seconds without an event or extension API call, when one event or API call runs past 5 minutes, or "when a `fetch()` response takes more than 30 seconds to arrive"; "Any global variables you set will be lost" [Chrome SW lifecycle]. Firefox event pages "unload after a few seconds of inactivity", and listeners "must be registered synchronously" at the top level [MDN background].
- Effect holds no state that needs to outlive an event. Each Save can be a fresh `Effect.runPromise(program.pipe(Effect.provide(layers)))` inside a listener registered synchronously at module top level. Layers are rebuilt on each wake, at no measurable cost here. Don't keep a long-lived `ManagedRuntime` or cache anything in Effect `Ref`s across events. Persist anything that must survive in `storage`.
- Don't use `NodeRuntime.runMain` or `Runtime.makeRunMain`: in 4.2.1 that path installs a `setInterval` keep-alive [Effect source, `Runtime.js`], and the migration notes describe keep-alive as a process-lifetime concern [Effect keep-alive]. A timer does not extend an extension worker's lifetime either way; only events and extension API calls reset the idle timer [Chrome SW lifecycle].
- One consequence for the spec rather than for Effect: the "! for a few seconds" badge clear is a timer (`Effect.sleep` is `setTimeout`). If Firefox unloads the event page sooner than the delay, the clear never runs. Keep the delay short, or set the badge per tab so a reload clears it anyway.

## Modelling the seams

Effect's documented pattern is a `Context.Service` per dependency, a `Layer` for each implementation, and test layers swapped in at the edge [Effect testing docs, "Testing services with shared layers"; Effect MIGRATION.md, "Services"]. For this extension:

- **`SettingsStore`** over `storage.sync`: `read` (the raw value, decoded by the caller with `Schema`) and `write`. The live layer is two `Effect.promise` calls.
- **`ReaderApi`**: `save(url, token)` and `checkToken(token)`, returning decoded results or the tagged errors. The live layer is `Effect.tryPromise` around `fetch` plus `Schema.decodeUnknownEffect` on the JSON. To fake at the lowest seam, read `fetch` from a `Context.Reference` (`Context.Reference("Fetch", { defaultValue: () => globalThis.fetch })`), so tests swap one function, not the whole API.
- **`Badge`** over `action.setBadgeText`, `setBadgeBackgroundColor`, and `setTitle`, per tab.
- **`Tabs` and options page**: only `runtime.openOptionsPage` is needed on the no-token path, so it can sit on `Badge` or its own one-method service. Don't build a general `Tabs` service.

The Save program then has type `Effect<void, never, Badge | ReaderApi | SettingsStore>`, mapping each tagged error to a badge state with `Effect.catchTags`, and tests without a browser.

**Testing:** Effect recommends `@effect/vitest`. `it.effect` runs an Effect as a test, `layer(...)` shares a layer across a block, and `TestClock` drives `Effect.sleep` without waiting [Effect testing docs]. In this research, a three-case test (no token gives `MissingToken`, a 401 gives `Unauthorised`, and a 201 decodes the document) ran in 207 ms with `@effect/vitest` 4.2.1 and `vitest` 5.1.2, faking only `fetch` through `FetchHttpClient.Fetch` [Measured; test in the appendix]. The same approach works with a project-owned `Fetch` reference when `tryPromise` is the transport.

## AMO source code submission

- Source is required when the add-on uses "tools that generate a single file from other files, such as browserify or webpack", "code minifiers", or "any other custom tool that takes files, applies pre-processing, and generates file(s)" [AMO source]. The policies cover "transpiled, minified or otherwise machine-generated code" [AMO policies, "Source Code Submission"]. An esbuild bundle of TypeScript is machine-generated **whether or not it is minified**, so shipping it unminified does not remove the requirement.
- Unlisted does not exempt it: "all add-ons undergo automated validation before they are signed", and "all add-ons, including self-distributed ones, are subject to be manually reviewed at any time after submission" under the Add-on Policies [AMO signing].
- The source package needs a README with OS and environment, tool versions and installation, and the exact commands to reproduce the build, plus the lockfile. Tools must be open source and not web-based. Reviewers default to Ubuntu 24.04.4 LTS, Node 24.14.0, and npm 11.9.0 unless told otherwise. The limit is 200 MB [AMO source]. Dependencies must be "downloaded only through the respective official package managers", and third-party libraries must be unmodified release versions [AMO policies].
- `web-ext sign --channel=unlisted --upload-source-code=<archive>` attaches the source in the same step (web-ext 10.9.0 `--help`).
- `web-ext lint` 10.9.0 reports **0 errors, 0 warnings, and 0 notices** for an MV3 manifest with `background.scripts` carrying either the minified or the unminified bundle [Measured].

## Recommendation

- **Use Effect 4 (`effect@^4.2`)** with deep imports only: `effect/Context`, `effect/Data`, `effect/Effect`, `effect/Layer`, and `effect/Schema`. All five are `@stability stable` [Effect source]. Enforce it with ESLint's `no-restricted-imports` on the bare `effect` specifier, because one barrel import silently adds about 290 kB.
- **HTTP: `Effect.tryPromise` around `fetch`**, inside a `ReaderApi` service, with response bodies decoded by `Schema`. Skip `effect/http`: it costs about 54 kB for two endpoints, and its modules are `@stability unstable`, which permits breaking changes in minor releases [Effect MIGRATION.md; `http/FetchHttpClient.js`]. Pass `tryPromise`'s `signal` to `fetch` so interruption aborts the request.
- **Errors:** `Data.TaggedError` classes for the badge reasons, matched with `Effect.catchTags`. `Schema.TaggedErrorClass` is only worth it if errors need encoding.
- **Running:** register listeners synchronously at top level and call `Effect.runPromise` per event. Use no `ManagedRuntime`, no `runMain`, and no `SchemaJITCompiler/enable` import.
- **Testing:** `vitest` 5 with `@effect/vitest`, using `it.effect` and `Layer.succeed` fakes for `Badge`, `ReaderApi`, and `SettingsStore`, and a fake `fetch` through a `Context.Reference` for `ReaderApi` itself.
- **Build and AMO:** ship an **unminified** esbuild bundle (about 200 kB, readable by a reviewer, and the size is irrelevant on local disk), and **always upload source** with `web-ext sign --upload-source-code`: a `git archive` of the tagged commit with `package-lock.json` and a README giving the build commands and Node and npm versions. Minifying would save about 110 kB that nobody downloads over a network, and would make a manual review harder.
- **The cost to weigh:** the plain-TypeScript slice is 625 bytes and does the same job. Effect buys typed errors, a `Schema` decode, and injectable services for testing. At this extension's size, that is a preference, not a necessity. If the map wants the smallest possible extension, plain TypeScript with a hand-written decode and an injected `fetch` meets every requirement here.

## Appendix: measurement

Run in a throwaway directory outside the repo:

```sh
npm init -y
npm install effect@4.2.1 esbuild@0.28.2 typescript@7.0.2 web-ext@10.9.0 @effect/vitest@4.2.1 vitest@5.1.2
# For the v3 row, in a sibling directory ../effect3-bench:
#   npm install effect@3.22.6 @effect/platform@0.97.2
```

`src/shared.ts`:

```ts
import * as Context from "effect/Context"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

export class MissingToken extends Data.TaggedError("MissingToken") {}
export class RateLimited extends Data.TaggedError("RateLimited")<{ readonly retryAfter: string | null }> {}
export class SaveFailed extends Data.TaggedError("SaveFailed")<{ readonly reason: string }> {}
export class Unauthorised extends Data.TaggedError("Unauthorised") {}

export const Settings = Schema.Struct({ token: Schema.NonEmptyString })
export const SavedDocument = Schema.Struct({ id: Schema.String, url: Schema.String })

export class SettingsStore extends Context.Service<SettingsStore, {
  readonly read: Effect.Effect<unknown>
}>()("SettingsStore") {}

declare const chrome: { storage: { sync: { get(keys: string[]): Promise<Record<string, unknown>> } } }
export const ChromeSettingsStore = Layer.succeed(SettingsStore, {
  read: Effect.promise(() => chrome.storage.sync.get(["token"]))
})

export const readToken = Effect.gen(function*() {
  const raw = yield* (yield* SettingsStore).read
  const { token } = yield* Schema.decodeUnknownEffect(Settings)(raw).pipe(
    Effect.mapError(() => new MissingToken())
  )
  return token
})

export const SAVE_URL = "https://readwise.io/api/v3/save/"
```

`src/try-promise.ts`:

```ts
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { ChromeSettingsStore, RateLimited, readToken, SAVE_URL, SavedDocument, SaveFailed, Unauthorised } from "./shared.ts"

const save = (url: string) =>
  Effect.gen(function*() {
    const token = yield* readToken
    const response = yield* Effect.tryPromise({
      try: (signal) => fetch(SAVE_URL, {
        method: "POST",
        signal,
        headers: { "Authorization": `Token ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url, location: "later", saved_using: "Simple Readwise Read Later" })
      }),
      catch: (error) => new SaveFailed({ reason: String(error) })
    })
    if (response.status === 401) return yield* new Unauthorised()
    if (response.status === 429) return yield* new RateLimited({ retryAfter: response.headers.get("retry-after") })
    if (!response.ok) return yield* new SaveFailed({ reason: `HTTP ${response.status}` })
    const body = yield* Effect.tryPromise({
      try: () => response.json(),
      catch: () => new SaveFailed({ reason: "Response was not JSON" })
    })
    return yield* Schema.decodeUnknownEffect(SavedDocument)(body).pipe(
      Effect.mapError((error) => new SaveFailed({ reason: error.message }))
    )
  })

export const run = (url: string) =>
  save(url).pipe(
    Effect.provide(ChromeSettingsStore),
    Effect.match({ onFailure: (error) => error._tag, onSuccess: () => "saved" }),
    Effect.runPromise
  )
```

`src/fetch-client.ts`:

```ts
import * as Effect from "effect/Effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import { ChromeSettingsStore, RateLimited, readToken, SAVE_URL, SavedDocument, SaveFailed, Unauthorised } from "./shared.ts"

export const save = (url: string) =>
  Effect.gen(function*() {
    const token = yield* readToken
    const client = yield* HttpClient.HttpClient
    const request = HttpClientRequest.post(SAVE_URL).pipe(
      HttpClientRequest.setHeader("Authorization", `Token ${token}`),
      HttpClientRequest.bodyJsonUnsafe({ url, location: "later", saved_using: "Simple Readwise Read Later" })
    )
    const response = yield* client.execute(request).pipe(
      Effect.mapError((error) => new SaveFailed({ reason: error.message }))
    )
    if (response.status === 401) return yield* new Unauthorised()
    if (response.status === 429) return yield* new RateLimited({ retryAfter: response.headers["retry-after"] ?? null })
    if (response.status >= 300) return yield* new SaveFailed({ reason: `HTTP ${response.status}` })
    return yield* HttpClientResponse.schemaBodyJson(SavedDocument)(response).pipe(
      Effect.mapError((error) => new SaveFailed({ reason: error.message }))
    )
  })

export const run = (url: string) =>
  save(url).pipe(
    Effect.provide([ChromeSettingsStore, FetchHttpClient.layer]),
    Effect.match({ onFailure: (error) => error._tag, onSuccess: () => "saved" }),
    Effect.runPromise
  )
```

`src/plain.ts` is the same flow as `try-promise.ts` with `async`/`await`, a `typeof` check in place of `Schema`, and string results in place of tagged errors. The barrel variants in `src-barrel/` are identical except that they import `{ Context, Data, Effect, Layer, Schema }` from `"effect"` and the HTTP modules from `"effect/http"`. The v3 variant swaps in `Context.Tag`, `Schema.decodeUnknown`, `HttpClientRequest.bodyUnsafeJson`, and `@effect/platform/*` imports.

`measure.sh`:

```zsh
#!/bin/zsh
# Bundle each slice with esbuild (ESM, browser), minified and unminified,
# report raw and gzipped bytes, and grep the bundles for CSP- or platform-hostile code.
set -uo pipefail
cd "${0:A:h}"
rm -rf out && mkdir out
typeset -A slices=(
  plain src/plain.ts
  v4-deep-try-promise src/try-promise.ts
  v4-deep-fetch-client src/fetch-client.ts
  v4-barrel-try-promise src-barrel/try-promise.ts
  v4-barrel-fetch-client src-barrel/fetch-client.ts
  v3-deep-fetch-client ../effect3-bench/src/fetch-client.ts
)
for name in plain v4-deep-try-promise v4-deep-fetch-client v4-barrel-try-promise v4-barrel-fetch-client v3-deep-fetch-client; do
  entry=$slices[$name]
  for mode in min full; do
    flags=(--bundle --format=esm --platform=browser --target=chrome120,firefox128 --log-level=warning)
    [[ $mode == min ]] && flags+=(--minify)
    npx --no-install esbuild $entry $flags --outfile=out/$name.$mode.js 2>&1 | grep -v '^npm notice'
    raw=$(wc -c < out/$name.$mode.js | tr -d ' ')
    gz=$(gzip -9 -c out/$name.$mode.js | wc -c | tr -d ' ')
    printf '%-26s %-4s raw %8s  gzip %7s\n' $name $mode $raw $gz
  done
done
print -- '--- eval / Function constructor'
grep -nE '(^|[^A-Za-z0-9_$])(eval|Function)\(|globalThis\.Function' out/*.full.js
print -- '--- DOM-only or Node globals'
grep -nE '(^|[^A-Za-z0-9_$.])(document|window|localStorage|sessionStorage|XMLHttpRequest|require|process)[.(]|"node:' out/*.full.js
```

`sw-probe.mjs` (run as `node sw-probe.mjs <path to playwright-core/index.mjs>`), with `src/probe.ts` being `Object.assign(globalThis, { evaluatedAt: performance.now(), runFetchClient, runTryPromise })` over the two `run` exports:

```js
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const [playwrightCore] = process.argv.slice(2)
const { chromium } = await import(playwrightCore)
const here = dirname(fileURLToPath(import.meta.url))
const ext = join(here, "ext-sw")
rmSync(ext, { force: true, recursive: true })
mkdirSync(ext)
execFileSync(join(here, "node_modules/.bin/esbuild"), [
  "src/probe.ts", "--bundle", "--format=esm", "--platform=browser", "--minify", `--outfile=${ext}/background.js`
], { cwd: here })
writeFileSync(join(ext, "manifest.json"), JSON.stringify({
  manifest_version: 3,
  name: "Effect SW probe",
  version: "0.0.1",
  background: { service_worker: "background.js", type: "module" },
  host_permissions: ["https://readwise.io/*"],
  permissions: ["storage"]
}))

const profile = mkdtempSync(join(tmpdir(), "effect-sw-probe-"))
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`]
})
try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  const errors = []
  worker.on("console", (message) => { if (message.type() === "error") errors.push(message.text()) })
  const result = await worker.evaluate(async () => {
    const url = "https://example.com/"
    await chrome.storage.sync.clear()
    const noToken = [await runFetchClient(url), await runTryPromise(url)]
    await chrome.storage.sync.set({ token: "not-a-real-token" })
    const badToken = [await runFetchClient(url), await runTryPromise(url)]
    return { badToken, evaluatedAtMs: evaluatedAt, noToken, userAgent: navigator.userAgent }
  })
  console.log(JSON.stringify({ ...result, consoleErrors: errors }, null, 2))
} finally {
  await context.close()
  rmSync(profile, { force: true, recursive: true })
}
```

Output: `noToken: ["MissingToken", "MissingToken"]`, `badToken: ["Unauthorised", "Unauthorised"]`, `consoleErrors: []`, `evaluatedAtMs` 12.6 to 13.1, `HeadlessChrome/159.0.0.0`.

`lint.sh` bundled `src/background.ts` (a top-level `chrome.action.onClicked` listener calling `run`) minified and unminified into a directory with an MV3 manifest (`"background": { "scripts": ["background.js"], "type": "module" }`, a gecko ID, `storage`, and `https://readwise.io/*`), then ran `web-ext lint --source-dir=<dir>`. Both reported 0 errors, 0 notices, and 0 warnings.

`src/save.test.ts` (3 passed, `vitest` 5.1.2):

```ts
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import { save } from "./fetch-client.ts"
import { SettingsStore } from "./shared.ts"

const settings = (stored: unknown) => Layer.succeed(SettingsStore, { read: Effect.succeed(stored) })
const respond = (status: number, body: unknown) =>
  Layer.provideMerge(
    FetchHttpClient.layer,
    Layer.succeed(FetchHttpClient.Fetch, async () => Response.json(body, { status }))
  )

describe("save", () => {
  it.effect("a missing token fails with MissingToken before any request", () =>
    Effect.gen(function*() {
      const error = yield* Effect.flip(save("https://example.com/"))
      assert.strictEqual(error._tag, "MissingToken")
    }).pipe(Effect.provide([settings({}), respond(201, {})])))

  it.effect("a 401 maps to Unauthorised", () =>
    Effect.gen(function*() {
      const error = yield* Effect.flip(save("https://example.com/"))
      assert.strictEqual(error._tag, "Unauthorised")
    }).pipe(Effect.provide([settings({ token: "t" }), respond(401, { detail: "no" })])))

  it.effect("a 201 decodes the saved document", () =>
    Effect.gen(function*() {
      const document = yield* save("https://example.com/")
      assert.deepStrictEqual(document, { id: "1", url: "https://read.readwise.io/1" })
    }).pipe(Effect.provide([settings({ token: "t" }), respond(201, { id: "1", url: "https://read.readwise.io/1" })])))
})
```
