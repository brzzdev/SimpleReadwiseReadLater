import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { ReaderApiLive } from "./reader-api.ts";
import { ReaderTabsLive } from "./reader-tabs.ts";
import { ReaderUrls, ReaderUrlsLive } from "./reader-urls.ts";
import { makeTabPresses } from "./save.ts";
import { SettingsPageLive } from "./settings-page.ts";
import { SettingsStoreLive } from "./settings-store.ts";
import { ToolbarButton, ToolbarButtonLive } from "./toolbar-button.ts";

const services = Layer.mergeAll(
  ReaderApiLive,
  ReaderTabsLive,
  ReaderUrlsLive,
  SettingsPageLive,
  SettingsStoreLive,
  ToolbarButtonLive,
);

const { pressTab, readerUrls, toolbarButton } = Effect.runSync(
  Effect.gen(function* () {
    return {
      pressTab: yield* makeTabPresses,
      readerUrls: yield* ReaderUrls,
      toolbarButton: yield* ToolbarButton,
    };
  }).pipe(Effect.provide(services), Scope.provide(Scope.makeUnsafe())),
);

browser.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) {
    return;
  }
  pressTab(tab.id, tab.url);
});

// A reload keeps the tab's URL, so only its loading status reports it.
browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url === undefined && changeInfo.status !== "loading") {
    return;
  }
  void Effect.runPromise(Effect.andThen(toolbarButton.clear(tabId), readerUrls.forget(tabId)));
});

browser.tabs.onRemoved.addListener((tabId) => {
  void Effect.runPromise(readerUrls.forget(tabId));
});
