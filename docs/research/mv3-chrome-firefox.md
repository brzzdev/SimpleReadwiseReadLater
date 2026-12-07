# One MV3 source tree for Chrome and Firefox

Research for [#4](https://github.com/brzzdev/SimpleReadwiseReadLater/issues/4), under the map [#2](https://github.com/brzzdev/SimpleReadwiseReadLater/issues/2). Gathered on 7 December 2026.

The question: what does one Manifest V3 source tree need to load and behave identically in current Chrome and Firefox, given a background script, a toolbar action with no popup, a keyboard command, an options page, and `storage.sync`?

Sources are the Chrome extension docs, MDN WebExtensions, Firefox Extension Workshop, Firefox release notes, `web-ext`, and, where the docs are silent, the browsers' own source. Source links are pinned to these commits:

- Chromium [`b7a59afd`](https://github.com/chromium/chromium/tree/b7a59afd9df9c8b77320986fba2d1b05a18bfef0)
- Firefox [`1f33ef71`](https://github.com/mozilla-firefox/firefox/tree/1f33ef717c9d8db6506e3205cdd37980c51ee3c4)
- addons-server [`4e49db82`](https://github.com/mozilla/addons-server/tree/4e49db82c339b0df81c8e1a127cd30f5c8308488)
- web-ext [`ad8210b7`](https://github.com/mozilla/web-ext/tree/ad8210b7150bb4fbbdb57230b2eee85db3a139b5) (10.9.0)

## Summary

- **Background:** one manifest can declare both `service_worker` and `scripts`. Chrome 121+ uses the service worker and Firefox 121+ uses the event page, but Chrome shows a manifest warning for `background.scripts`.
- **Host permissions:** Firefox 127+ grants `host_permissions` at install, and the user can revoke them later. Today, Readwise's API echoes any `Origin` in its CORS headers, so the request would still succeed without the permission. That is observed behaviour, not documented.
- **Badge:** both browsers clear per-tab action state on a cross-document navigation (reload included) and when the tab closes. Neither clears it on `pushState` or a hash change. The cheapest fix is a `tabs.onUpdated` listener, which needs no extra permission because `activeTab` survives same-document navigations in both browsers.
- **`storage.sync`:** both browsers allow 100 KB in total, 8 KB per item, and 512 items. Firefox needs `browser_specific_settings.gecko.id`. With sync off, both keep the data locally.
- **`commands`:** Alt+Shift+S is not taken by either browser's own shortcuts on any desktop platform. Clashes with the OS, input methods, or other extensions can't be ruled out from source. Users rebind at `chrome://extensions/shortcuts` or in Firefox's Manage Extension Shortcuts.
- **Signing:** `web-ext sign --channel=unlisted` needs AMO API credentials and a `gecko.id`. A bundled build needs a source upload under Mozilla's rules, and `--upload-source-code` attaches one.
- **Permissions:** `activeTab` is enough in both browsers for a click or a command, and `tabs` isn't needed.
- **Recommendation:** one shared base manifest plus a small per-browser overlay at build time, covering `background`, `browser_specific_settings`, `action.default_area`, and `minimum_chrome_version`.

## Background: `service_worker` versus `scripts`

Yes, one manifest can declare both, and each browser picks its own:

```json
"background": {
  "scripts": ["background.js"],
  "service_worker": "background.js"
}
```

- MDN says: "To support browsers with different Manifest V3 background script implementations, specify both `scripts` and `service_worker`… Browsers that support extension background service workers use `service_worker`, while browsers that use event pages for this case use `scripts`." ([MDN `background`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background))
- **Chrome:** "before Chrome 121, Chrome refuses to load a Manifest V3 extension with `background.scripts` or `background.page` present. From Chrome 121, their presence in a Manifest V3 extension is ignored." (same page)
- **Chrome warning:** Chrome ignores the key but still emits a load warning, `'background.scripts' requires manifest version of 2 or lower.` Chromium's own test asserts this for a manifest with both keys, with the comment "This allows a developer to ship a single extension and for the browser to choose the appropriate key." ([`extension_manifests_background_unittest.cc` L322–L342](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/common/extensions/manifest_tests/extension_manifests_background_unittest.cc#L322-L342)) For an unpacked load, that warning shows on `chrome://extensions`.
- **Firefox:** "`background.service_worker` is not supported." Firefox "supports `background.scripts`… if `service_worker` is not specified or the service worker feature is disabled. Before Firefox 120, Firefox did not start the background page if `service_worker` was present… From Firefox 121, the background page starts as expected, regardless of the presence of `service_worker`." ([MDN `background`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)) Firefox's manifest schema accepts `service_worker` as a known property, so it raises no warning ([`schemas/manifest.json` L136](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/schemas/manifest.json#L136)).
- **Event pages:** Firefox runs MV3 background scripts as non-persistent event pages, from Firefox 106 ([Extension Workshop MV3 migration guide](https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/)). `persistent: true` is an error in MV3 ([MDN `background`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)).
- **Bundling:** because esbuild bundles to one classic script, `type: "module"` isn't needed. It defaults to `classic` (same page).

**Versions:** Chrome 121+ and Firefox 121+ for the dual declaration. The Firefox floor below (140) covers this.

## Host permissions for `readwise.io`

- **Firefox at install:** "Until Firefox 126, a Manifest V3 extension's requested host permissions weren't displayed in the install prompt. From Firefox 127, host permissions listed in `host_permissions` and `content_scripts` are displayed in the install prompt", and they are "granted on installation". However, "if an extension update requests new host permissions, these are not shown to the user" ([MDN `host_permissions`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions); [Extension Workshop MV3 migration guide](https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/)). So the permission has to be in the first signed version, not added in an update.
- **Firefox after install:** "Users can grant or revoke host permissions on an ad hoc basis." MDN advises checking with `permissions.contains` and asking with `permissions.request` ([MDN `host_permissions`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions)).
- **Chrome:** "Chrome displays the permissions in the install prompt" (same page). An unpacked load has no prompt.
- **What the permission buys:** fetch access "to those origins without cross-origin restrictions" ([MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions)). Without it, a service-worker fetch "will be treated as a cross-origin request" ([Chrome: cross-origin network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)), so CORS applies. Under the [Fetch Standard](https://fetch.spec.whatwg.org/#concept-cors-check), a failed CORS check is a network error, which `fetch()` reports by rejecting with a `TypeError`. HTTP errors such as 401 or 429 resolve normally ([MDN `fetch()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch)).
- **Readwise's CORS (observed, not documented):** I sent preflights and real requests with a bad token on 7 December 2026. `OPTIONS` and `POST https://readwise.io/api/v3/save/` and `GET https://readwise.io/api/v2/auth/` all returned `access-control-allow-origin` echoing the request's `Origin`, whether that was `moz-extension://…`, `chrome-extension://…`, or `https://example.org`. They also returned `access-control-allow-credentials: true`, and `authorization, content-type` were in `access-control-allow-headers`. So today a Save would succeed in either browser even with the host permission revoked or never declared. Readwise can change this at any time.

**Implication:** declare `"host_permissions": ["https://readwise.io/*"]`. It is the documented route, it is granted at install in Firefox 127+ and in Chrome, and it can't be added in a later update without the user's action in Firefox. Treat a rejected `fetch` as a network failure for the "!" badge. Declaring no host permission is an option, but it relies on Readwise's CORS staying open.

## Per-tab badge lifetime

`action.setBadgeText({ tabId, text })` keeps per-tab state. Here is when each browser drops it:

| Event | Chrome | Firefox |
| --- | --- | --- |
| Reload | Cleared | Cleared |
| Cross-document navigation (link, typed URL, redirect, back/forward to another document) | Cleared | Cleared |
| Same-document navigation (`history.pushState`, `replaceState`, hash change) | **Kept** | **Kept** |
| Tab closed | Cleared | Cleared (state is garbage-collected) |

- **Chrome:** `ExtensionActionRunner::DidFinishNavigation` returns early when `navigation_handle->IsSameDocument()`. Otherwise it calls `ClearAllValuesForTab`, which erases the tab's badge text, colours, title, icon, and popup. `WebContentsDestroyed` does the same on close ([`extension_action_runner.cc` L483–L528](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/browser/extensions/extension_action_runner.cc#L483-L528)). A reload commits a new document, so it clears too. The Chrome docs mention only that tab-specific state "automatically resets when the tab is closed" ([Chrome `action`](https://developer.chrome.com/docs/extensions/reference/api/action)).
- **Firefox:** `TabContext.onLocationChange` sets `fromBrowse = !(flags & LOCATION_CHANGE_SAME_DOCUMENT)`, commenting "fromBrowse will be false in case of e.g. a hash change or history.pushState" ([`ext-browser.js` L250–L264](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/browser/components/extensions/parent/ext-browser.js#L250-L264)). `handleLocationChange` clears the tab's data only `if (fromBrowse)` ([`ExtensionActions.sys.mjs` L172–L176](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/ExtensionActions.sys.mjs#L172-L176)). Per-tab data lives in a `WeakMap` keyed by the tab element ([L207](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/browser/components/extensions/parent/ext-browser.js#L207)). MDN: "The text is reset when the user navigates this tab to a new page" ([MDN `setBadgeText`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/action/setBadgeText)).

So on single-page apps such as YouTube, X, or GitHub, a ✓ survives moving to a different article in both browsers. Whether that matters is a product call for the map.

**Cheapest way to clear it on a same-document change:** a `tabs.onUpdated` listener that clears the badge when `changeInfo.url` arrives for a tab showing ✓. This needs no new permission, because the `activeTab` grant from the Save survives same-document navigations in both browsers:

- **Chrome:** `ActiveTabPermissionGranter::DidFinishNavigation` returns early for `IsSameDocument()`, and also keeps the grant across same-origin cross-document navigations on web origins ([`active_tab_permission_granter.cc` L352–L382](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/extensions/browser/permissions/active_tab_permission_granter.cc#L352-L382)). A tab-specific `activeTab` grant unscrubs the tab's URL ([`extension_tab_util.cc` L176–L182](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/browser/extensions/extension_tab_util.cc#L176-L182)).
- **Firefox:** `activeTab` is tied to the tab's `innerWindowID`, which a same-document navigation doesn't change ([`ext-tabs-base.js` L214–L221](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/parent/ext-tabs-base.js#L214-L221)). `onUpdated` passes `url` through when `tab.hasTabPermission`, which includes `activeTab` ([`ext-tabs.js` L273](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/browser/components/extensions/parent/ext-tabs.js#L273); [`ext-tabs-base.js` L196–L202](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/parent/ext-tabs-base.js#L196-L202)). It emits a `url` on every top-level location change, same-document ones included ([`ext-tabs-base.js` L1695–L1700](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/parent/ext-tabs-base.js#L1695-L1700)). MDN's `activeTab` page agrees: same-document navigations "don't [end access]: the document and its origin are unchanged, so access is preserved" ([MDN `activeTab`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission)).
- **Cost:** Firefox supports a listener filter, `{ properties: ["url"] }` (Firefox 88+), with `tabId` also available ([MDN `tabs.onUpdated`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/onUpdated)). Chrome's `onUpdated.addListener` takes no filter ([Chrome `tabs`](https://developer.chrome.com/docs/extensions/reference/api/tabs)). A top-level listener therefore wakes Chrome's service worker on tab updates everywhere. Each wake costs a microtask and an early return.
- **Not traced:** I didn't trace in Chromium source that a `pushState` fires `onUpdated` with `url`. The docs say only "the tab's URL if it has changed". Test it before relying on it.
- **Avoid:** `webNavigation.onHistoryStateUpdated` works too, but `webNavigation` carries Chrome's "Read your browsing history" warning ([Chrome permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)). `tabs` carries the same warning.

**Visibility caveat:** Firefox's `action.default_area` defaults to `"menupanel"` (since Firefox 109), so the button and its badge sit inside the extensions panel unless the manifest says `"navbar"` or the user pins it ([MDN `action`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/action); [Firefox 109 release notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/109)). `default_area` is Firefox-only. In Chrome, actions "appear in the extensions menu (the puzzle piece icon)" until the user pins them. An extension can read but not set this with `action.getUserSettings().isOnToolbar` (Chrome 91+) ([Chrome `action`](https://developer.chrome.com/docs/extensions/reference/api/action)). A keyboard-command Save in an unpinned Chrome install gives no visible feedback.

## `storage.sync`

- **Quotas:** both browsers allow 102,400 bytes in total, 8,192 bytes per item, and 512 items ([MDN `storage.sync`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/sync); [Chrome `storage`](https://developer.chrome.com/docs/extensions/reference/api/storage)). Chrome also limits writes to 1,800 an hour and 120 a minute. MDN documents no write-rate limit for Firefox. A single token is far inside all of these.
- **Add-on ID:** "The implementation of `storage.sync` in Firefox relies on the Add-on ID. If you use `storage.sync`, you must set an ID for your extension using the `browser_specific_settings` manifest.json key." ([MDN `storage.sync`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/sync)) MV3 also needs the ID to sign at all: "You must create an ID for signing Manifest V3 extensions; AMO does not assign an ID." ([MDN `browser_specific_settings`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings))
- **Chrome's unpacked ID:** an unpacked Chrome extension without a manifest `key` gets an ID hashed from its directory path ([`extension.cc` L176–L179](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/extensions/common/extension.cc#L176-L179)). Chrome sync data is keyed by extension ID, so loading the build from a different path, or on another machine at a different path, gives a new ID and an empty `storage.sync`. A `key` keeps the ID stable ([Chrome manifest `key`](https://developer.chrome.com/docs/extensions/reference/manifest/key)). This matters only if the token should follow you between Chrome installs.
- **Sync off, Chrome:** "If disabled, it behaves like `storage.local`." "Chrome stores the data locally when the browser is offline and resumes syncing when it's back online." ([Chrome `storage`](https://developer.chrome.com/docs/extensions/reference/api/storage))
- **Sync off, Firefox:** the docs don't say. The source shows every `storage.sync` call going to a local Rust store keyed by extension ID ([`ExtensionStorageSync.sys.mjs` L16–L67](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/ExtensionStorageSync.sys.mjs#L16-L67)), so reads and writes work whether or not the user is signed in. Data leaves the device only if the user has "`Add-ons` selected in the 'Sync' section", every 10 minutes or on Sync Now. "Firefox for Android does not synchronize data." ([MDN `storage.sync`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/sync))
- **Not encrypted:** "The storage area is not encrypted and shouldn't be used for storing confidential user information." ([MDN `storage`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage)) Chrome's page says "If you're working with sensitive user data, instead use `storage.session`" ([Chrome `storage`](https://developer.chrome.com/docs/extensions/reference/api/storage)). The map already chose `storage.sync` for the token. This is the trade-off it accepted, and it would come up again in a store listing.

## `commands`: Alt+Shift+S

**Rules:**

- **Chrome:** "Extension command shortcuts must include either `Ctrl` or `Alt`." "On macOS `Ctrl` is automatically converted into `Command`." "Key combinations that involve `Ctrl+Alt` are not permitted." Platform keys are `default`, `chromeos`, `linux`, `mac`, and `windows` ([Chrome `commands`](https://developer.chrome.com/docs/extensions/reference/api/commands)).
- **Firefox:** accepts a modifier plus an optional secondary modifier (Shift, or from Firefox 63 another modifier) plus a key ([MDN `commands`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/commands)).
- **Alt on macOS:** in both browsers, `Alt` is the Option key on macOS. `"Alt+Shift+S"` as `default` is therefore Option+Shift+S on Mac and Alt+Shift+S on Windows and Linux.

**Clashes with the browser's own shortcuts:**

- **Chrome on Windows and Linux:** the accelerator table's Alt+Shift bindings are I (feedback), B, D, T, A, R, and N, plus the tab-group set C, P, X, Z, and W. None uses S ([`accelerator_table.cc`](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/browser/ui/accelerator_table.cc#L131-L326)).
- **Chrome on macOS:** neither the Mac accelerator list ([`accelerators_cocoa.mm`](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/browser/ui/cocoa/accelerators_cocoa.mm)) nor the main menu ([`main_menu_builder.mm`](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/chrome/browser/ui/cocoa/main_menu_builder.mm)) binds Option+Shift+S.
- **Firefox:** the main keyset has no binding whose modifiers are Alt+Shift alone. Every Alt+Shift entry also has Accel, such as Picture-in-Picture on Mac ([`browser-sets.inc.xhtml`](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/browser/base/content/browser-sets.inc.xhtml)). Firefox's Screenshots shortcut is Accel+Shift+S, not Alt.

**Not confirmed:**

- **The OS and input methods:** macOS uses Option+Shift+S to type a character on many layouts. I couldn't confirm from browser source whether the extension shortcut then swallows that character in text fields. Windows uses Alt+Shift on its own to switch input languages.
- **Other extensions:** Chrome says "Certain operating system and Chrome shortcuts… always take priority", and if two extensions claim the same keys, "the second extension's shortcut won't register" ([Chrome `commands`](https://developer.chrome.com/docs/extensions/reference/api/commands)). Firefox says the same of browser or add-on conflicts: "your event handler will not be called" ([MDN `commands`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/commands)). Neither warns the user. Chrome's docs suggest checking `commands.getAll()` for a blank shortcut.

**Rebinding:** in Chrome, at `chrome://extensions/shortcuts`; an extension can't change it programmatically. In Firefox, in about:addons under Manage Extension Shortcuts, which `commands.openShortcutSettings()` opens; the extension can also call `commands.update()` ([MDN `commands`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/commands)).

**Wiring:** name the command `_execute_action`. In both browsers it behaves as a toolbar click, so one `action.onClicked` handler serves both triggers, and `commands.onCommand` doesn't fire. The Chrome docs' example says the `onClicked` listener runs "when the user either clicks the extension's action or triggers the keyboard shortcut" ([Chrome `commands`](https://developer.chrome.com/docs/extensions/reference/api/commands)). In Firefox, the shortcut calls `action.triggerAction` ([`ExtensionShortcuts.sys.mjs` L455–L474](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/ExtensionShortcuts.sys.mjs#L455-L474)), which grants `activeTab` and then dispatches the click ([`ExtensionActions.sys.mjs` L240–L260](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/ExtensionActions.sys.mjs#L240-L260)). `_execute_action` has existed in Firefox since 109 ([release notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/109)).

## `web-ext sign` for an unlisted add-on

- **Credentials:** `web-ext sign` needs AMO API credentials, a JWT issuer and secret, passed as `--api-key` and `--api-secret` or `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` ([web-ext command reference](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/)).
- **Channel:** `--channel` is required (`listed` or `unlisted`) since web-ext 8. The default `--approval-timeout` is 15 minutes. web-ext 10 needs Node.js 22+ (same page).
- **Add-on ID:** for anything but MV2, web-ext refuses to sign without one: `'An extension ID must be specified in the manifest.json file.'` ([`sign.js` L74–L80](https://github.com/mozilla/web-ext/blob/ad8210b7150bb4fbbdb57230b2eee85db3a139b5/src/cmd/sign.js#L74-L80)). The ID is an email-like string of 80 characters or fewer, or a GUID, and AMO checks that it is unique on first signing ([MDN `browser_specific_settings`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings)).
- **Review:** unlisted add-ons get the same automated validation. Signing "can take up to 24 hours", and self-distributed add-ons "are subject to be manually reviewed at any time after submission" ([signing and distribution overview](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)).
- **Source code:** Mozilla requires source "when its code was created using… tools that combine files into one, such as browserify or webpack", with build instructions and the lockfile. Obfuscation is banned and minification is discouraged ([source code submission](https://extensionworkshop.com/documentation/publish/source-code-submission/)). That page doesn't separate listed from unlisted, but the Add-on Policies cover "Listed and Self-distributed Add-ons" alike ([Add-on Policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)). An esbuild bundle counts as combined files, even unminified. Pass a source zip with `--upload-source-code` (web-ext 8+), which attaches it to the version ([`submit-addon.js` L525–L536](https://github.com/mozilla/web-ext/blob/ad8210b7150bb4fbbdb57230b2eee85db3a139b5/src/util/submit-addon.js#L525-L536)). Effect adds bundle size but isn't a problem under these rules, as long as the output stays readable.
- **Data collection:** new extensions must declare `browser_specific_settings.gecko.data_collection_permissions` "for new extension submitted to addons.mozilla.org from November 3, 2025" ([MDN `browser_specific_settings`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings)). The consent prompt exists only in Firefox 140+ desktop and 142+ Android, and Mozilla suggests `strict_min_version` 140 for new extensions ([Firefox built-in data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)).
  - `browsingActivity` covers "specific URLs, domains" (same page), and a Save sends the tab URL to Readwise, so `required: ["browsingActivity"]` is the honest declaration. Whether sending data to the user's own Readwise account counts isn't addressed in the docs.
  - In addons-server, a missing declaration is upgraded to an error only for new add-ons uploaded through the Developer Hub web form (`UPLOAD_SOURCE_DEVHUB`). An API upload such as `web-ext sign` sees it as a linter warning ([`devhub/tasks.py` L401–L429](https://github.com/mozilla/addons-server/blob/4e49db82c339b0df81c8e1a127cd30f5c8308488/src/olympia/devhub/tasks.py#L401-L429)). Declare it anyway, since a warning fails the zero-warnings bar.

## `activeTab` versus `tabs`

`activeTab` is enough in both browsers, and `tabs` isn't needed.

- **Chrome:** `activeTab` is granted by "executing the extension's action" or a shortcut "from the commands API". It lets the extension "get the URL, title, and favicon for that tab via an API that returns a tabs.Tab object", "displays no warning message during installation", and "is revoked when the user navigates away or closes the tab" ([Chrome `activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)). `tabs` would add the "Read your browsing history" warning ([Chrome permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)).
- **Firefox:** `activeTab` is granted on a toolbar-button click or "activating a keyboard shortcut defined by the extension with the commands API" (Firefox 63+). It lets the extension "read the privileged properties of the tab's `tabs.Tab` object: `url`, `title`, and `favIconUrl`. Otherwise, these properties require the `"tabs"` permission or a matching host permission." ([MDN `activeTab`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission))
- **Revocation differs:** Chrome keeps access "while the tab stays on the same origin, including across reloads". Firefox ends it on "any navigation resulting in a new document" (same page). Either way, the `tab` passed to `action.onClicked` carries the URL at the moment of the click or command.

## Other cross-browser details

- **`browser.*` namespace:** Chrome exposes it from Chrome 148, as the same objects as `chrome.*` ("`chrome.tabs === browser.tabs`"), and recommends `"minimum_chrome_version": "148"` for new extensions ([Chrome: browser namespace](https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace)). Firefox has always had it. One source tree can call `browser.*` directly, with no polyfill ([MDN Chrome incompatibilities](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Chrome_incompatibilities)).
- **Options page:** `options_ui: { page }` works in both browsers. It embeds in `chrome://extensions` or about:addons unless `open_in_tab: true`. Embedded options pages in Chrome can't use the Tabs API ([Chrome options page](https://developer.chrome.com/docs/extensions/develop/ui/options-page); [MDN `options_ui`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/options_ui)). Don't set `browser_style: true`, which is unsupported in MV3 from Firefox 118. `runtime.openOptionsPage()` covers "no token → open settings" in both.
- **Keys the other browser ignores:** Chrome silently ignores `browser_specific_settings`, which is in its `kIgnoredUnrecognizedKeys` list ([`manifest_constants.h` L16–L26](https://github.com/chromium/chromium/blob/b7a59afd9df9c8b77320986fba2d1b05a18bfef0/extensions/common/manifest_constants.h#L16-L26)). Firefox's schema knows `minimum_chrome_version` ([`schemas/manifest.json` L104](https://github.com/mozilla-firefox/firefox/blob/1f33ef717c9d8db6506e3205cdd37980c51ee3c4/toolkit/components/extensions/schemas/manifest.json#L104)). The only cross-browser key that causes a warning is `background.scripts` in Chrome.

## Recommended manifest shape

**Use one base manifest plus a per-browser overlay, merged by the build script.** The esbuild step already writes a separate output directory per browser: Chrome loads one unpacked and `web-ext` signs the other. Spreading a few keys over a shared base costs a handful of lines, and it removes the one Chrome warning a fully shared manifest can't avoid.

A fully shared manifest does work in Chrome 121+ and Firefox 121+, at the price of that warning. It's the fallback if the overlay ever feels like ceremony.

Base (shared):

```json
{
  "manifest_version": 3,
  "name": "…",
  "version": "…",
  "action": { "default_title": "Save to Reader Later", "default_icon": { "…": "…" } },
  "commands": {
    "_execute_action": {
      "suggested_key": { "default": "Alt+Shift+S" },
      "description": "Save this tab to Reader as Later"
    }
  },
  "host_permissions": ["https://readwise.io/*"],
  "options_ui": { "page": "options.html" },
  "permissions": ["activeTab", "storage"]
}
```

Chrome overlay:

```json
{
  "background": { "service_worker": "background.js" },
  "minimum_chrome_version": "148"
}
```

Firefox overlay:

```json
{
  "action": { "default_area": "navbar" },
  "background": { "scripts": ["background.js"] },
  "browser_specific_settings": {
    "gecko": {
      "data_collection_permissions": { "required": ["browsingActivity"] },
      "id": "…@…",
      "strict_min_version": "140.0"
    }
  }
}
```

The Firefox `action` overlay must be deep-merged with the base `action`, not spread over it.

Decisions this leaves for the map:

1. Should a same-document navigation clear the ✓? If yes, add the `tabs.onUpdated` listener described above.
2. Is the floor Chrome 148 (native `browser.*`) or lower? Lower needs a `globalThis.browser ??= chrome` guard.
3. Should Chrome get a manifest `key` so the unpacked ID, and with it `storage.sync`, stays stable across checkouts?
4. Is `browsingActivity` the right data-collection declaration?
