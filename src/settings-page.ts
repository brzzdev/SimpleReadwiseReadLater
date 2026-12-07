import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export const storedTokenCheckRequested = "storedTokenCheckRequested";

export class SettingsPage extends Context.Service<
  SettingsPage,
  { readonly open: Effect.Effect<void> }
>()("SettingsPage") {}

// openOptionsPage only focuses a Settings page that is already open, so ask it to check the Token
// again; a page that has just opened checks on load and may not be listening yet.
export const SettingsPageLive = Layer.succeed(SettingsPage, {
  open: Effect.promise(() => browser.runtime.openOptionsPage()).pipe(
    Effect.andThen(
      Effect.tryPromise(() => browser.runtime.sendMessage(storedTokenCheckRequested)).pipe(
        Effect.ignoreCause,
      ),
    ),
  ),
});
