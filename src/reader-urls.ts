import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const decodeReaderUrl = Schema.decodeUnknownOption(Schema.String);

export class ReaderUrls extends Context.Service<
  ReaderUrls,
  {
    readonly forget: (tabId: number) => Effect.Effect<void>;
    readonly lookUp: (tabId: number) => Effect.Effect<Option.Option<string>>;
    readonly remember: (tabId: number, readerUrl: string) => Effect.Effect<void>;
  }
>()("ReaderUrls") {}

const keyOf = (tabId: number) => `readerUrl.${tabId}`;

export const ReaderUrlsLive = Layer.succeed(ReaderUrls, {
  forget: (tabId) => Effect.promise(() => browser.storage.session.remove(keyOf(tabId))),
  lookUp: (tabId) =>
    Effect.promise(() => browser.storage.session.get(keyOf(tabId))).pipe(
      Effect.map((stored) => decodeReaderUrl(stored[keyOf(tabId)])),
    ),
  remember: (tabId, readerUrl) =>
    Effect.promise(() => browser.storage.session.set({ [keyOf(tabId)]: readerUrl })),
});
