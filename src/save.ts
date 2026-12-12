import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Option from "effect/Option";
import { ReaderApi } from "./reader-api.ts";
import { ReaderTabs } from "./reader-tabs.ts";
import { SavedPages } from "./saved-pages.ts";
import { SettingsPage } from "./settings-page.ts";
import { SettingsStore } from "./settings-store.ts";
import { SaveOutcome, ToolbarButton } from "./toolbar-button.ts";

const webProtocols = new Set(["http:", "https:"]);

const isWebPage = (url: string) => webProtocols.has(URL.parse(url)?.protocol ?? "");

export const save = (tabId: number, url: string | undefined) =>
  Effect.gen(function* () {
    const toolbarButton = yield* ToolbarButton;
    if (url === undefined || !isWebPage(url)) {
      return yield* toolbarButton.show(
        tabId,
        SaveOutcome.Failed({ reason: "Only web pages can be saved" }),
      );
    }
    const settingsPage = yield* SettingsPage;
    const store = yield* SettingsStore;
    const token = yield* store.read;
    if (Option.isNone(token)) {
      return yield* settingsPage.open;
    }
    const api = yield* ReaderApi;
    const savedPages = yield* SavedPages;
    const failed = (reason: string) => toolbarButton.show(tabId, SaveOutcome.Failed({ reason }));
    const saved = (readerUrl: Option.Option<string>) =>
      Effect.gen(function* () {
        yield* savedPages.remember(tabId, {
          pageUrl: url,
          readerUrl: Option.getOrUndefined(readerUrl),
        });
        yield* toolbarButton.show(tabId, SaveOutcome.Saved());
        if (Option.isSome(readerUrl) && (yield* store.readOpenAfterSaving)) {
          const readerTabs = yield* ReaderTabs;
          yield* readerTabs.open(tabId, readerUrl.value);
        }
      });

    // A Save that a newer press interrupted can still store its Reader URL afterwards.
    yield* savedPages.forget(tabId);
    yield* toolbarButton.show(tabId, SaveOutcome.Saving());
    yield* api.save(url, token.value).pipe(
      Effect.flatMap(saved),
      Effect.catchTags({
        RateLimited: ({ retryAfterSeconds }) =>
          failed(
            Option.match(retryAfterSeconds, {
              onNone: () => "Too many saves, try again shortly",
              onSome: (seconds) => `Too many saves, try again in ${seconds} s`,
            }),
          ),
        ServerError: ({ status }) => failed(`Readwise error (${status})`),
        Unauthorised: () => toolbarButton.clear(tabId).pipe(Effect.andThen(settingsPage.open)),
        Unreachable: () => failed("Couldn't reach Readwise"),
        UrlRejected: () => failed("Reader couldn't save this URL"),
      }),
    );
  });

export const press = (tabId: number, url: string | undefined) =>
  Effect.gen(function* () {
    const readerTabs = yield* ReaderTabs;
    const savedPages = yield* SavedPages;
    const toolbarButton = yield* ToolbarButton;
    // The browser takes the ✓ off a reloaded tab without telling the extension.
    const [savedPage, showsSaved] = yield* Effect.all(
      [savedPages.lookUp(tabId), toolbarButton.showsSaved(tabId)],
      { concurrency: "unbounded" },
    );
    const page = Option.getOrUndefined(savedPage);
    if (showsSaved && page?.readerUrl !== undefined && page.pageUrl === url) {
      return yield* readerTabs.open(tabId, page.readerUrl);
    }
    yield* save(tabId, url);
  });

export const tabUpdated = (
  tabId: number,
  changeInfo: browser.tabs._OnUpdatedChangeInfo,
  currentUrl: Effect.Effect<string | undefined>,
) =>
  Effect.gen(function* () {
    const savedPages = yield* SavedPages;
    if (changeInfo.url === undefined) {
      if (changeInfo.status !== "complete") {
        return;
      }
      const page = yield* savedPages.lookUp(tabId);
      if (Option.isNone(page)) {
        return;
      }
      const url = yield* currentUrl;
      if (!url || url === page.value.pageUrl) {
        return;
      }
    }
    const toolbarButton = yield* ToolbarButton;
    yield* toolbarButton.clear(tabId);
    yield* savedPages.forget(tabId);
  });

export const makeTabPresses = Effect.map(
  FiberMap.makeRuntime<Effect.Services<ReturnType<typeof press>>, number>(),
  (run) => (tabId: number, url: string | undefined) => {
    run(tabId, press(tabId, url));
  },
);
