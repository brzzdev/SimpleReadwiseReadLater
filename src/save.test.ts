import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";
import { Fetch, ReaderApiLive } from "./reader-api.ts";
import { ReaderTabs } from "./reader-tabs.ts";
import { makeTabPresses, press, save, tabUpdated } from "./save.ts";
import { type SavedPage, SavedPages } from "./saved-pages.ts";
import { SettingsPage } from "./settings-page.ts";
import { SettingsStore } from "./settings-store.ts";
import { SaveOutcome, ToolbarButton } from "./toolbar-button.ts";

const tabId = 7;
const token = "stored-token";

type Event =
  | { readonly kind: "clear"; readonly tabId: number }
  | { readonly articleTabId: number; readonly kind: "readerOpened"; readonly readerUrl: string }
  | { readonly kind: "settingsOpened" }
  | { readonly kind: "show"; readonly outcome: SaveOutcome; readonly tabId: number }
  | { readonly kind: "tokenRead" };

const harness = (
  respond: () => Promise<Response>,
  { openAfterSaving = false, stored = Option.some(token) } = {},
) => {
  const events: Array<Event> = [];
  const requests: Array<{ readonly init: RequestInit | undefined; readonly input: unknown }> = [];
  const savedPages = new Map<number, SavedPage>();
  const shownOutcomes = new Map<number, SaveOutcome>();
  const fetch: typeof globalThis.fetch = (input, init) => {
    requests.push({ init, input });
    return respond();
  };
  const layer = Layer.mergeAll(
    Layer.succeed(ReaderTabs, {
      open: (articleTabId, readerUrl) =>
        Effect.sync(() => events.push({ articleTabId, kind: "readerOpened", readerUrl })),
    }),
    Layer.succeed(SavedPages, {
      forget: (tabId) => Effect.sync(() => savedPages.delete(tabId)),
      lookUp: (tabId) => Effect.sync(() => Option.fromNullishOr(savedPages.get(tabId))),
      remember: (tabId, savedPage) => Effect.sync(() => savedPages.set(tabId, savedPage)),
    }),
    Layer.succeed(ToolbarButton, {
      clear: (tabId) =>
        Effect.sync(() => {
          shownOutcomes.delete(tabId);
          events.push({ kind: "clear", tabId });
        }),
      show: (tabId, outcome) =>
        Effect.sync(() => {
          shownOutcomes.set(tabId, outcome);
          events.push({ kind: "show", outcome, tabId });
        }),
      showsSaved: (tabId) => Effect.sync(() => shownOutcomes.get(tabId)?._tag === "Saved"),
    }),
    Layer.succeed(SettingsPage, {
      open: Effect.sync(() => events.push({ kind: "settingsOpened" })),
    }),
    Layer.succeed(SettingsStore, {
      read: Effect.sync(() => {
        events.push({ kind: "tokenRead" });
        return stored;
      }),
      readOpenAfterSaving: Effect.succeed(openAfterSaving),
      write: () => Effect.die("a Save never writes the token"),
      writeOpenAfterSaving: () => Effect.die("a Save never changes the setting"),
    }),
    ReaderApiLive.pipe(Layer.provide(Layer.succeed(Fetch, fetch))),
  );
  const browserResetsButton = (tabId: number) => shownOutcomes.delete(tabId);
  return { browserResetsButton, events, layer, requests };
};

const respondWith =
  (
    status: number,
    { body, headers = {} }: { body?: string | undefined; headers?: Record<string, string> } = {},
  ) =>
  () =>
    Promise.resolve(new Response(body, { headers, status }));

it.effect.each(["chrome://extensions/", undefined])(
  "a tab at %s fails as not a web page without reading the token or sending a request",
  (url) => {
    const { events, layer, requests } = harness(respondWith(201));
    return Effect.gen(function* () {
      yield* save(tabId, url);
      expect(events).toEqual([
        {
          kind: "show",
          outcome: SaveOutcome.Failed({ reason: "Only web pages can be saved" }),
          tabId,
        },
      ]);
      expect(requests).toEqual([]);
    }).pipe(Effect.provide(layer));
  },
);

it.effect("with no token stored, a Save opens Settings and sends no request or outcome", () => {
  const { events, layer, requests } = harness(respondWith(201), {
    openAfterSaving: true,
    stored: Option.none(),
  });
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([{ kind: "tokenRead" }, { kind: "settingsOpened" }]);
    expect(requests).toEqual([]);
  }).pipe(Effect.provide(layer));
});

it.effect.each([201, 200])("a %i shows saving, then saved", (status) => {
  const { events, layer } = harness(respondWith(status));
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([
      { kind: "tokenRead" },
      { kind: "show", outcome: SaveOutcome.Saving(), tabId },
      { kind: "show", outcome: SaveOutcome.Saved(), tabId },
    ]);
  }).pipe(Effect.provide(layer));
});

it.effect("a Save posts the tab's URL to Later with the token and no cookies", () => {
  const { layer, requests } = harness(respondWith(201));
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article?id=1#part");
    expect(requests).toEqual([
      {
        init: expect.objectContaining({
          credentials: "omit",
          headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
          method: "POST",
        }),
        input: "https://readwise.io/api/v3/save/",
      },
    ]);
    const body = requests[0]?.init?.body;
    const sent: unknown = typeof body === "string" && JSON.parse(body);
    expect(sent).toEqual({
      location: "later",
      saved_using: "Simple Read Later",
      url: "https://example.com/article?id=1#part",
    });
  }).pipe(Effect.provide(layer));
});

it.effect.each([
  { answer: "a 400", reason: "Reader couldn't save this URL", respond: respondWith(400) },
  {
    answer: "a 429 with Retry-After in seconds",
    reason: "Too many saves, try again in 30 s",
    respond: respondWith(429, { headers: { "Retry-After": "30" } }),
  },
  {
    answer: "a 429 without Retry-After",
    reason: "Too many saves, try again shortly",
    respond: respondWith(429),
  },
  { answer: "a 204", reason: "Readwise error (204)", respond: respondWith(204) },
  { answer: "a 500", reason: "Readwise error (500)", respond: respondWith(500) },
  {
    answer: "a network failure",
    reason: "Couldn't reach Readwise",
    respond: () => Promise.reject(new TypeError("Failed to fetch")),
  },
])("a Save answered by $answer shows saving, then fails with $reason", ({ reason, respond }) => {
  const { events, layer } = harness(respond, { openAfterSaving: true });
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([
      { kind: "tokenRead" },
      { kind: "show", outcome: SaveOutcome.Saving(), tabId },
      { kind: "show", outcome: SaveOutcome.Failed({ reason }), tabId },
    ]);
  }).pipe(Effect.provide(layer));
});

it.effect("a 401 clears the saving outcome and opens Settings", () => {
  const { events, layer } = harness(respondWith(401), { openAfterSaving: true });
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([
      { kind: "tokenRead" },
      { kind: "show", outcome: SaveOutcome.Saving(), tabId },
      { kind: "clear", tabId },
      { kind: "settingsOpened" },
    ]);
  }).pipe(Effect.provide(layer));
});

const readerUrl = "https://read.readwise.io/read/01kabc";

const opened = { articleTabId: tabId, kind: "readerOpened", readerUrl };

it.effect.each([
  { afterSave: [], openAfterSaving: false, status: 200 },
  { afterSave: [], openAfterSaving: false, status: 201 },
  { afterSave: [opened], openAfterSaving: true, status: 200 },
  { afterSave: [opened], openAfterSaving: true, status: 201 },
])(
  "a $status with openAfterSaving=$openAfterSaving honours the setting and the next press opens Reader without another Save",
  ({ afterSave, openAfterSaving, status }) => {
    const { events, layer, requests } = harness(
      respondWith(status, { body: JSON.stringify({ id: "01kabc", url: readerUrl }) }),
      { openAfterSaving },
    );
    return Effect.gen(function* () {
      yield* press(tabId, "https://example.com/article");
      expect(events.filter(({ kind }) => kind !== "tokenRead")).toEqual([
        { kind: "show", outcome: SaveOutcome.Saving(), tabId },
        { kind: "show", outcome: SaveOutcome.Saved(), tabId },
        ...afterSave,
      ]);
      const beforeSecondPress = events.length;
      yield* press(tabId, "https://example.com/article");
      expect(events.slice(beforeSecondPress)).toEqual([opened]);
      expect(requests).toHaveLength(1);
    }).pipe(Effect.provide(layer));
  },
);

it.effect.each([JSON.stringify({ url: readerUrl }), undefined])(
  "a Firefox completion clears the ✓ only on a confirmed URL change after a Save returning %s",
  (body) => {
    const { events, layer } = harness(respondWith(201, { body }));
    const url = "https://example.com/article";
    const complete = { status: "complete" };
    return Effect.gen(function* () {
      yield* press(tabId, url);
      const savedPages = yield* SavedPages;
      const afterSave = events.length;
      yield* tabUpdated(tabId, complete, Effect.succeed(undefined));
      yield* tabUpdated(tabId, complete, Effect.succeed(url));
      expect(events.slice(afterSave)).toEqual([]);
      yield* tabUpdated(tabId, complete, Effect.succeed(`${url}#section`));
      expect(events.slice(afterSave)).toEqual([{ kind: "clear", tabId }]);
      expect(yield* savedPages.lookUp(tabId)).toEqual(Option.none());
    }).pipe(Effect.provide(layer));
  },
);

it.effect("a press on a tab that has moved to another page since its Save saves that page", () => {
  const { layer, requests } = harness(
    respondWith(201, { body: JSON.stringify({ id: "01kabc", url: readerUrl }) }),
  );
  return Effect.gen(function* () {
    yield* press(tabId, "https://example.com/article");
    yield* press(tabId, "https://example.com/next-article");
    expect(requests).toHaveLength(2);
  }).pipe(Effect.provide(layer));
});

it.effect("a press after the browser took the saved ✓ off a reloaded tab saves again", () => {
  const { browserResetsButton, layer, requests } = harness(
    respondWith(201, { body: JSON.stringify({ id: "01kabc", url: readerUrl }) }),
  );
  return Effect.gen(function* () {
    yield* press(tabId, "https://example.com/article");
    browserResetsButton(tabId);
    yield* press(tabId, "https://example.com/article");
    expect(requests).toHaveLength(2);
  }).pipe(Effect.provide(layer));
});

it.effect.each([
  { answer: "no body", body: undefined },
  { answer: "a body that isn't JSON", body: "<html>" },
  { answer: "no url", body: JSON.stringify({ id: "01kabc" }) },
  { answer: "an http: url", body: JSON.stringify({ url: "http://read.readwise.io/read/01kabc" }) },
  { answer: "a relative url", body: JSON.stringify({ url: "/read/01kabc" }) },
])("a 201 with $answer still shows saved, and the next press saves again", ({ body }) => {
  const { events, layer, requests } = harness(respondWith(201, { body }), {
    openAfterSaving: true,
  });
  return Effect.gen(function* () {
    yield* press(tabId, "https://example.com/article");
    yield* press(tabId, "https://example.com/article");
    expect(requests).toHaveLength(2);
    expect(events.filter(({ kind }) => kind !== "tokenRead")).toEqual([
      { kind: "show", outcome: SaveOutcome.Saving(), tabId },
      { kind: "show", outcome: SaveOutcome.Saved(), tabId },
      { kind: "show", outcome: SaveOutcome.Saving(), tabId },
      { kind: "show", outcome: SaveOutcome.Saved(), tabId },
    ]);
  }).pipe(Effect.provide(layer));
});

it.effect("a newer Save on a tab replaces one still waiting for Readwise", () => {
  const responses = [
    new Promise<Response>(() => {}),
    Promise.resolve(new Response(null, { status: 201 })),
  ];
  const { events, layer, requests } = harness(() => responses.shift() ?? respondWith(500)());
  return Effect.gen(function* () {
    const pressTab = yield* makeTabPresses;
    pressTab(tabId, "https://example.com/article");
    yield* TestClock.adjust("5 seconds");
    pressTab(tabId, "https://example.com/article");
    yield* TestClock.adjust("15 seconds");
    expect(requests).toHaveLength(2);
    expect(requests[0]?.init?.signal?.aborted).toBe(true);
    expect(events.at(-1)).toEqual({ kind: "show", outcome: SaveOutcome.Saved(), tabId });
  }).pipe(Effect.provide(layer));
});
