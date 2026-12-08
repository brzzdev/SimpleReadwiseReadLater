import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class ReaderTabs extends Context.Service<
  ReaderTabs,
  { readonly open: (articleTabId: number, readerUrl: string) => Effect.Effect<void> }
>()("ReaderTabs") {}

export const ReaderTabsLive = Layer.succeed(ReaderTabs, {
  open: (articleTabId, readerUrl) =>
    Effect.promise(async () => {
      const { index, windowId } = await browser.tabs.get(articleTabId);
      await browser.tabs.create({
        active: true,
        index: index + 1,
        openerTabId: articleTabId,
        url: readerUrl,
        windowId,
      });
    }),
});
