import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { ReaderApiLive } from "./reader-api.ts";
import { ReaderTabsLive } from "./reader-tabs.ts";
import { SavedPages, SavedPagesLive } from "./saved-pages.ts";
import { makeTabPresses } from "./save.ts";
import { SettingsPageLive } from "./settings-page.ts";
import { SettingsStoreLive } from "./settings-store.ts";
import { ToolbarButton, ToolbarButtonLive } from "./toolbar-button.ts";

const services = Layer.mergeAll(
  ReaderApiLive,
  ReaderTabsLive,
  SavedPagesLive,
  SettingsPageLive,
  SettingsStoreLive,
  ToolbarButtonLive,
);

const { pressTab, savedPages, toolbarButton } = Effect.runSync(
  Effect.gen(function* () {
    return {
      pressTab: yield* makeTabPresses,
      savedPages: yield* SavedPages,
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

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url === undefined) {
    return;
  }
  void Effect.runPromise(Effect.andThen(toolbarButton.clear(tabId), savedPages.forget(tabId)));
});

browser.tabs.onRemoved.addListener((tabId) => {
  void Effect.runPromise(savedPages.forget(tabId));
});
