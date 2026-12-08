# Simple Read Later for Readwise

A Chrome and Firefox extension that saves the current tab to Readwise Reader as **Later** in one click, or with Alt+Shift+S (Option+Shift+S on macOS), and pressing either again on the saved tab opens the **Document** in Reader.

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

## Loading in Firefox

Either run it in a throwaway profile:

```sh
pnpm exec web-ext run --source-dir dist/firefox
```

Or load it into your own profile until the next restart: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and choose `dist/firefox/manifest.json`.

Firefox places the button on the toolbar by default.
