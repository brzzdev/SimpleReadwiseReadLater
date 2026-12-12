# Simple Read Later for Readwise

A Chrome and Firefox extension that saves the current tab to Readwise Reader as **Later** in one click, or with Alt+Shift+S (Option+Shift+S on macOS); pressing either again on a saved tab opens the **Document** in Reader.

## Building

You need Node 26 and pnpm 12; `packageManager` in `package.json` pins the exact pnpm version.

```sh
pnpm install --frozen-lockfile
pnpm build
```

`pnpm build` writes an unpacked extension for each browser to `dist/chrome` and `dist/firefox`.

`pnpm check` runs everything CI runs: formatting, lint, type checks, tests, the build, and `web-ext lint`. The pre-commit hook runs it too, and `pnpm install` installs that hook.

## Loading in Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `dist/chrome`.
3. Pin the button: open the puzzle-piece **Extensions** menu in the toolbar and click the pin next to Simple Read Later for Readwise.

Chrome can't pin the button for you. Without it, a Save from the keyboard shortcut still happens, but its Save outcome has nowhere to show.

After a rebuild, click the reload icon on the extension's card.

The manifest's `key` gives the extension the ID `hbilkkadnghdagajhmbgjmlieonngffi` wherever `dist/chrome` lives, so a Token saved from one checkout is still there in another. The matching private key lives in 1Password, never in the repo.

## Installing in Firefox

Firefox keeps only signed add-ons installed, so `pnpm sign:firefox` submits the build to addons.mozilla.org (AMO) as an unlisted add-on. It refuses to run with uncommitted changes, then installs the locked dependencies, builds, packs `HEAD` with `git archive` as the source upload, and writes the signed `.xpi` to `web-ext-artifacts/`. AMO accepts each version once, so bump `version` in `package.json` before signing again.

It reads AMO API credentials from `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET`. With them in 1Password:

```sh
WEB_EXT_API_KEY='op://Dev/Firefox Developer/username' \
WEB_EXT_API_SECRET='op://Dev/Firefox Developer/password' \
op run -- pnpm sign:firefox
```

Install the `.xpi` from `about:addons`: open the gear menu and choose **Install Add-on From File…**.

## Developing in Firefox

Either run it in a throwaway profile:

```sh
pnpm exec web-ext run --source-dir dist/firefox
```

Or load it into your own profile until the next restart: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and choose `dist/firefox/manifest.json`.

Firefox places the button on the toolbar by default.

## Building from the source archive

For AMO reviewers. The signed builds are made on macOS 27.2 with Node 26 and pnpm 12.26.0, which Corepack installs from `packageManager` in `package.json`. Node 26 no longer bundles Corepack, so install it first. From the unpacked source archive:

```sh
npm install --global corepack
corepack enable
pnpm install --frozen-lockfile --ignore-scripts && pnpm build
```

`--ignore-scripts` skips installing the Git hooks, which fails outside a Git checkout. The build bundles `src/` with esbuild, unminified, and writes the add-on to `dist/firefox`.
