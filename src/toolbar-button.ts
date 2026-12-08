import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export type SaveOutcome = Data.TaggedEnum<{
  Failed: { readonly reason: string };
  Saved: {};
  Saving: {};
}>;
export const SaveOutcome = Data.taggedEnum<SaveOutcome>();

export class ToolbarButton extends Context.Service<
  ToolbarButton,
  {
    readonly clear: (tabId: number) => Effect.Effect<void>;
    readonly show: (tabId: number, outcome: SaveOutcome) => Effect.Effect<void>;
    readonly showsSaved: (tabId: number) => Effect.Effect<boolean>;
  }
>()("ToolbarButton") {}

const iconPaths = (name: "failed" | "saved" | "saving") => ({
  16: `icons/${name}-16.png`,
  32: `icons/${name}-32.png`,
});

export const appearanceOf = SaveOutcome.$match({
  Failed: ({ reason }) => ({ path: iconPaths("failed"), tooltip: reason }),
  Saved: () => ({ path: iconPaths("saved"), tooltip: "Saved to Later. Click to open in Reader." }),
  Saving: () => ({ path: iconPaths("saving"), tooltip: "Saving…" }),
});

export const ToolbarButtonLive = Layer.sync(ToolbarButton, () => {
  const { action } = browser.runtime.getManifest();
  const defaultIcon = action?.default_icon;
  const defaultTooltip = action?.default_title ?? "";
  // Icons load asynchronously, so each update waits for the last to land, or an older one could win.
  let lastUpdate: Promise<unknown> = Promise.resolve();
  const update = (
    tabId: number,
    { path, tooltip }: { path: browser.action._SetIconDetails["path"]; tooltip: string },
  ) =>
    Effect.promise(() => {
      lastUpdate = lastUpdate
        .then(() =>
          Promise.all([
            browser.action.setIcon({ path, tabId }),
            browser.action.setTitle({ tabId, title: tooltip }),
          ]),
        )
        // A tab closed mid-Save rejects these calls, and there is nothing left to show.
        .catch(() => undefined);
      return lastUpdate;
    });
  return {
    clear: (tabId) => update(tabId, { path: defaultIcon, tooltip: defaultTooltip }),
    show: (tabId, outcome) => update(tabId, appearanceOf(outcome)),
    showsSaved: (tabId) =>
      Effect.promise(() => lastUpdate.then(() => browser.action.getTitle({ tabId }))).pipe(
        Effect.map((tooltip) => tooltip === appearanceOf(SaveOutcome.Saved()).tooltip),
      ),
  };
});
