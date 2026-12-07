import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";
import { Badge, SaveOutcome } from "./badge.ts";
import { Fetch, ReaderApiLive } from "./reader-api.ts";
import { makeTabSaves, save } from "./save.ts";
import { SettingsPage } from "./settings-page.ts";
import { SettingsStore } from "./settings-store.ts";

const tabId = 7;
const token = "stored-token";

type Event =
  | { readonly kind: "badge"; readonly outcome: SaveOutcome; readonly tabId: number }
  | { readonly kind: "clear"; readonly tabId: number }
  | { readonly kind: "settingsOpened" }
  | { readonly kind: "tokenRead" };

const harness = (respond: () => Promise<Response>, stored = Option.some(token)) => {
  const events: Array<Event> = [];
  const requests: Array<{ readonly init: RequestInit | undefined; readonly input: unknown }> = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    requests.push({ init, input });
    return respond();
  };
  const layer = Layer.mergeAll(
    ReaderApiLive.pipe(Layer.provide(Layer.succeed(Fetch, fetch))),
    Layer.succeed(Badge, {
      clear: (tabId) => Effect.sync(() => events.push({ kind: "clear", tabId })),
      show: (tabId, outcome) => Effect.sync(() => events.push({ kind: "badge", outcome, tabId })),
    }),
    Layer.succeed(SettingsPage, {
      open: Effect.sync(() => events.push({ kind: "settingsOpened" })),
    }),
    Layer.succeed(SettingsStore, {
      read: Effect.sync(() => {
        events.push({ kind: "tokenRead" });
        return stored;
      }),
      write: () => Effect.die("a Save never writes the token"),
    }),
  );
  return { events, layer, requests };
};

const respondWith =
  (status: number, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(new Response(null, { headers, status }));

it.effect.each(["chrome://extensions/", undefined])(
  "a tab at %s fails as not a web page without reading the token or sending a request",
  (url) => {
    const { events, layer, requests } = harness(respondWith(201));
    return Effect.gen(function* () {
      yield* save(tabId, url);
      expect(events).toEqual([
        {
          kind: "badge",
          outcome: SaveOutcome.Failed({ reason: "Only web pages can be saved" }),
          tabId,
        },
      ]);
      expect(requests).toEqual([]);
    }).pipe(Effect.provide(layer));
  },
);

it.effect("with no token stored, a Save opens Settings and sends no request or badge", () => {
  const { events, layer, requests } = harness(respondWith(201), Option.none());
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
      { kind: "badge", outcome: SaveOutcome.Saving(), tabId },
      { kind: "badge", outcome: SaveOutcome.Saved(), tabId },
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
    expect(typeof body === "string" && JSON.parse(body)).toEqual({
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
    respond: respondWith(429, { "Retry-After": "30" }),
  },
  {
    answer: "a 429 without Retry-After",
    reason: "Too many saves, try again shortly",
    respond: respondWith(429),
  },
  {
    answer: "a 429 with Retry-After as a date",
    reason: "Too many saves, try again shortly",
    respond: respondWith(429, { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" }),
  },
  { answer: "a 204", reason: "Readwise error (204)", respond: respondWith(204) },
  { answer: "a 500", reason: "Readwise error (500)", respond: respondWith(500) },
  {
    answer: "a network failure",
    reason: "Couldn't reach Readwise",
    respond: () => Promise.reject(new TypeError("Failed to fetch")),
  },
])("a Save answered by $answer shows saving, then fails with $reason", ({ reason, respond }) => {
  const { events, layer } = harness(respond);
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([
      { kind: "tokenRead" },
      { kind: "badge", outcome: SaveOutcome.Saving(), tabId },
      { kind: "badge", outcome: SaveOutcome.Failed({ reason }), tabId },
    ]);
  }).pipe(Effect.provide(layer));
});

it.effect("a 401 clears the saving badge and opens Settings", () => {
  const { events, layer } = harness(respondWith(401));
  return Effect.gen(function* () {
    yield* save(tabId, "https://example.com/article");
    expect(events).toEqual([
      { kind: "tokenRead" },
      { kind: "badge", outcome: SaveOutcome.Saving(), tabId },
      { kind: "clear", tabId },
      { kind: "settingsOpened" },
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
    const saveTab = yield* makeTabSaves;
    saveTab(tabId, "https://example.com/article");
    yield* TestClock.adjust("5 seconds");
    saveTab(tabId, "https://example.com/article");
    yield* TestClock.adjust("15 seconds");
    expect(requests).toHaveLength(2);
    expect(requests[0]?.init?.signal?.aborted).toBe(true);
    expect(events.at(-1)).toEqual({ kind: "badge", outcome: SaveOutcome.Saved(), tabId });
  }).pipe(Effect.provide(layer));
});
