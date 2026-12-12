import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const SavedPage = Schema.Struct({
  pageUrl: Schema.String,
  readerUrl: Schema.optional(Schema.String),
});
export type SavedPage = typeof SavedPage.Type;
const decodeSavedPage = Schema.decodeUnknownOption(SavedPage);

export class SavedPages extends Context.Service<
  SavedPages,
  {
    readonly forget: (tabId: number) => Effect.Effect<void>;
    readonly lookUp: (tabId: number) => Effect.Effect<Option.Option<SavedPage>>;
    readonly remember: (tabId: number, savedPage: SavedPage) => Effect.Effect<void>;
  }
>()("SavedPages") {}

const keyOf = (tabId: number) => `savedPage.${tabId}`;

export const SavedPagesLive = Layer.succeed(SavedPages, {
  forget: (tabId) => Effect.promise(() => browser.storage.session.remove(keyOf(tabId))),
  lookUp: (tabId) =>
    Effect.promise(() => browser.storage.session.get(keyOf(tabId))).pipe(
      Effect.map((stored) => decodeSavedPage(stored[keyOf(tabId)])),
    ),
  remember: (tabId, savedPage) =>
    Effect.promise(() => browser.storage.session.set({ [keyOf(tabId)]: savedPage })),
});
