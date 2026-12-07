import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Badge, BadgeLive } from "./badge.ts";
import { ReaderApiLive } from "./reader-api.ts";
import { save } from "./save.ts";
import { SettingsPageLive } from "./settings-page.ts";
import { SettingsStoreLive } from "./settings-store.ts";

const services = Layer.mergeAll(BadgeLive, ReaderApiLive, SettingsPageLive, SettingsStoreLive);

browser.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) {
    return;
  }
  void Effect.runPromise(save(tab.id, tab.url).pipe(Effect.provide(services)));
});

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url === undefined) {
    return;
  }
  void Effect.runPromise(Badge.use((badge) => badge.clear(tabId)).pipe(Effect.provide(BadgeLive)));
});
