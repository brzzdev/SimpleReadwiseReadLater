import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { Badge, BadgeLive } from "./badge.ts";
import { ReaderApiLive } from "./reader-api.ts";
import { makeTabSaves } from "./save.ts";
import { SettingsPageLive } from "./settings-page.ts";
import { SettingsStoreLive } from "./settings-store.ts";

const services = Layer.mergeAll(BadgeLive, ReaderApiLive, SettingsPageLive, SettingsStoreLive);

const saveTab = Effect.runSync(
  makeTabSaves.pipe(Effect.provide(services), Scope.provide(Scope.makeUnsafe())),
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
  void Effect.runPromise(Badge.use((badge) => badge.clear(tabId)).pipe(Effect.provide(BadgeLive)));
});
