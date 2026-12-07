import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { ReaderApiLive } from "./reader-api.ts";
import { makeTabSaves } from "./save.ts";
import { SettingsPageLive } from "./settings-page.ts";
import { SettingsStoreLive } from "./settings-store.ts";
import { ToolbarButton, ToolbarButtonLive } from "./toolbar-button.ts";

const services = Layer.mergeAll(
  ReaderApiLive,
  SettingsPageLive,
  SettingsStoreLive,
  ToolbarButtonLive,
);

const { saveTab, toolbarButton } = Effect.runSync(
  Effect.gen(function* () {
    return { saveTab: yield* makeTabSaves, toolbarButton: yield* ToolbarButton };
  }).pipe(Effect.provide(services), Scope.provide(Scope.makeUnsafe())),
);

browser.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) {
    return;
  }
  saveTab(tab.id, tab.url);
});

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url === undefined) {
    return;
  }
  void Effect.runPromise(toolbarButton.clear(tabId));
});
