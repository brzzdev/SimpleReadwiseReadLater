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
  }
>()("ToolbarButton") {}

const iconPaths = (name: "failed" | "saved" | "saving") => ({
  16: `icons/${name}-16.png`,
  32: `icons/${name}-32.png`,
});

export const appearanceOf = SaveOutcome.$match({
  Failed: ({ reason }) => ({ path: iconPaths("failed"), tooltip: reason }),
  Saved: () => ({ path: iconPaths("saved"), tooltip: "Saved to Later" }),
  Saving: () => ({ path: iconPaths("saving"), tooltip: "Saving…" }),
});

// A tab closed mid-Save rejects these calls, and there is nothing left to show.
const ignoringClosedTabs = (update: () => Promise<unknown>) =>
  Effect.tryPromise(update).pipe(Effect.ignoreCause);

export const ToolbarButtonLive = Layer.sync(ToolbarButton, () => {
  const { action } = browser.runtime.getManifest();
  const defaultIcon = action?.default_icon;
  const defaultTooltip = action?.default_title ?? "";
  return {
    clear: (tabId) =>
      ignoringClosedTabs(() =>
        Promise.all([
          browser.action.setIcon({ path: defaultIcon, tabId }),
          browser.action.setTitle({ tabId, title: defaultTooltip }),
        ]),
      ),
    show: (tabId, outcome) => {
      const { path, tooltip } = appearanceOf(outcome);
      return ignoringClosedTabs(() =>
        Promise.all([
          browser.action.setIcon({ path, tabId }),
          browser.action.setTitle({ tabId, title: tooltip }),
        ]),
      );
    },
  };
});
