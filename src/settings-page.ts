import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class SettingsPage extends Context.Service<
  SettingsPage,
  { readonly open: Effect.Effect<void> }
>()("SettingsPage") {}

export const SettingsPageLive = Layer.succeed(SettingsPage, {
  open: Effect.promise(() => browser.runtime.openOptionsPage()),
});
