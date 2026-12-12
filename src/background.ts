import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { ReaderApiLive } from "./reader-api.ts";
import { ReaderTabsLive } from "./reader-tabs.ts";
import { makeTabPresses, tabUpdated } from "./save.ts";
import { SavedPages, SavedPagesLive } from "./saved-pages.ts";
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

const { pressTab, run } = Effect.runSync(
  Effect.gen(function* () {
    return {
      pressTab: yield* makeTabPresses,
      run: Effect.runPromiseWith(yield* Effect.context<SavedPages | ToolbarButton>()),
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
  if (changeInfo.url === undefined && changeInfo.status !== "complete") {
    return;
  }
  // Firefox can omit the URL from onUpdated even when activeTab grants access through tabs.get.
  const currentUrl = Effect.tryPromise(() => browser.tabs.get(tabId)).pipe(
    Effect.map((tab) => tab.url),
    Effect.orElseSucceed(() => undefined),
  );
  void run(tabUpdated(tabId, changeInfo, currentUrl));
});

browser.tabs.onRemoved.addListener((tabId) => {
  void run(SavedPages.use((pages) => pages.forget(tabId)));
});
