import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export const openAfterSavingKey = "openAfterSaving";
const StoredSettings = Schema.Struct({ token: Schema.NonEmptyString });
const decodeSettings = Schema.decodeUnknownOption(StoredSettings);

export class SettingsStore extends Context.Service<
  SettingsStore,
  {
    readonly read: Effect.Effect<Option.Option<string>>;
    readonly readOpenAfterSaving: Effect.Effect<boolean>;
    readonly write: (token: string) => Effect.Effect<void>;
    readonly writeOpenAfterSaving: (enabled: boolean) => Effect.Effect<void>;
  }
>()("SettingsStore") {}

export const SettingsStoreLive = Layer.succeed(SettingsStore, {
  read: Effect.promise(() => browser.storage.sync.get("token")).pipe(
    Effect.map((stored) => Option.map(decodeSettings(stored), ({ token }) => token)),
  ),
  readOpenAfterSaving: Effect.promise(async () => {
    const stored = await browser.storage.sync.get(openAfterSavingKey);
    return stored[openAfterSavingKey] === true;
  }),
  write: (token) => Effect.promise(() => browser.storage.sync.set({ token })),
  writeOpenAfterSaving: (enabled) =>
    Effect.promise(() => browser.storage.sync.set({ [openAfterSavingKey]: enabled })),
});
