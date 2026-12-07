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

export class Badge extends Context.Service<
  Badge,
  {
    readonly clear: (tabId: number) => Effect.Effect<void>;
    readonly show: (tabId: number, outcome: SaveOutcome) => Effect.Effect<void>;
  }
>()("Badge") {}

const green = "#1e8e3e";
const grey = "#5f6368";
const red = "#d93025";

const appearanceOf = SaveOutcome.$match({
  Failed: ({ reason }) => ({ colour: red, text: "!", tooltip: reason }),
  Saved: () => ({ colour: green, text: "✓", tooltip: "Saved to Later" }),
  Saving: () => ({ colour: grey, text: "…", tooltip: "Saving…" }),
});

// A tab closed mid-Save rejects these calls, and there is nothing left to show.
const ignoringClosedTabs = (update: () => Promise<unknown>) =>
  Effect.tryPromise(update).pipe(Effect.ignoreCause);

export const BadgeLive = Layer.sync(Badge, () => {
  const defaultTooltip = browser.runtime.getManifest().action?.default_title ?? "";
  return {
    clear: (tabId) =>
      ignoringClosedTabs(() =>
        Promise.all([
          browser.action.setBadgeText({ tabId, text: "" }),
          browser.action.setTitle({ tabId, title: defaultTooltip }),
        ]),
      ),
    show: (tabId, outcome) => {
      const { colour, text, tooltip } = appearanceOf(outcome);
      return ignoringClosedTabs(() =>
        Promise.all([
          browser.action.setBadgeBackgroundColor({ color: colour, tabId }),
          browser.action.setBadgeText({ tabId, text }),
          browser.action.setTitle({ tabId, title: tooltip }),
        ]),
      );
    },
  };
});
