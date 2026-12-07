import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Option from "effect/Option";
import { Badge, SaveOutcome } from "./badge.ts";
import { ReaderApi } from "./reader-api.ts";
import { SettingsPage } from "./settings-page.ts";
import { SettingsStore } from "./settings-store.ts";

const webProtocols = new Set(["http:", "https:"]);

const isWebPage = (url: string) => webProtocols.has(URL.parse(url)?.protocol ?? "");

export const save = (tabId: number, url: string | undefined) =>
  Effect.gen(function* () {
    const badge = yield* Badge;
    if (url === undefined || !isWebPage(url)) {
      return yield* badge.show(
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
    const failed = (reason: string) => badge.show(tabId, SaveOutcome.Failed({ reason }));
    yield* badge.show(tabId, SaveOutcome.Saving());
    yield* api.save(url, token.value).pipe(
      Effect.andThen(badge.show(tabId, SaveOutcome.Saved())),
      Effect.catchTags({
        RateLimited: ({ retryAfterSeconds }) =>
          failed(
            Option.match(retryAfterSeconds, {
              onNone: () => "Too many saves, try again shortly",
              onSome: (seconds) => `Too many saves, try again in ${seconds} s`,
            }),
          ),
        ServerError: ({ status }) => failed(`Readwise error (${status})`),
        Unauthorised: () => badge.clear(tabId).pipe(Effect.andThen(settingsPage.open)),
        Unreachable: () => failed("Couldn't reach Readwise"),
        UrlRejected: () => failed("Reader couldn't save this URL"),
      }),
    );
  });

export const makeTabSaves = Effect.map(
  FiberMap.makeRuntime<Badge | ReaderApi | SettingsPage | SettingsStore, number>(),
  (run) => (tabId: number, url: string | undefined) => {
    run(tabId, save(tabId, url));
  },
);
